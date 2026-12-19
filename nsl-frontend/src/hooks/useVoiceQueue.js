import { useCallback, useEffect, useRef, useState } from 'react';
import { listVoices, makeUtterance, pickVoice, ttsSupported } from '../services/speech.js';

/*
  Voice output queue (page 22).

  Rules
  - Only accepted messages are queued (the caller passes accepted transcript messages). Each message id is spoken at most once.
  - Muting stops audio and drops the queue; the transcript is unaffected. While muted nothing is queued.
  - Pause keeps the queue; new accepted sentences still queue. Resume continues from the interrupted sentence.
  - Skip drops the current audio item only. It never touches the transcript.
  - Replay speaks the last sentence again without creating a transcript entry.
  - If the wanted voice isn't available, status becomes "unavailable" and text carries on normally.
  - Speech never pauses recognition: this hook only reads messages.
*/
export function useVoiceQueue({ enabled, voiceName, voiceLang, rate, volume }) {
  const [voices, setVoices] = useState(listVoices());
  const [queue, setQueue] = useState([]);
  const [current, setCurrent] = useState(null); // { id, text, kind: 'msg' | 'replay', startedAt, estimate }
  const [paused, setPaused] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [spokenIds, setSpokenIds] = useState(() => new Set());
  const [, setTick] = useState(0);
  const seen = useRef(new Set());
  const token = useRef(0);
  const opts = useRef({});
  const currentRef = useRef(null);
  currentRef.current = current;
  opts.current = { voiceName, voiceLang, rate, volume };
  const supported = ttsSupported();

  useEffect(() => {
    if (!supported) return undefined;
    const h = () => setVoices(listVoices());
    window.speechSynthesis.addEventListener('voiceschanged', h);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', h);
  }, [supported]);

  useEffect(() => () => { if (supported) window.speechSynthesis.cancel(); }, [supported]);

  const cancelCurrent = useCallback(() => {
    token.current += 1; // the cancelled utterance's events are ignored
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  const say = useCallback((item) => {
    const { voiceName: name, voiceLang: lang, rate: r, volume: v } = opts.current;
    const available = listVoices();
    const voice = pickVoice(available, { voiceName: name, lang });
    if (!voice && lang === 'ne' && available.length > 0) { setUnavailable(true); return false; }
    const my = ++token.current;
    const u = makeUtterance(item.text, { voice, lang, rate: r, volume: v });
    const estimate = Math.max(1.5, item.text.split(/\s+/).length / (2.6 * r));
    u.onend = () => {
      if (my !== token.current) return;
      if (item.kind === 'msg') setSpokenIds((s) => new Set(s).add(item.id));
      setCurrent(null);
    };
    u.onerror = (e) => {
      if (my !== token.current || e.error === 'interrupted' || e.error === 'canceled') return;
      setCurrent(null);
      if (item.kind === 'msg') setQueue((q) => [item, ...q]);
      setUnavailable(true);
    };
    setCurrent({ ...item, startedAt: Date.now(), estimate });
    window.speechSynthesis.speak(u);
    return true;
  }, []);

  // Speak the next queued message whenever the voice is free
  useEffect(() => {
    if (!supported || !enabled || paused || unavailable || current || !queue.length) return;
    const [next, ...rest] = queue;
    if (say({ ...next, kind: 'msg' })) setQueue(rest);
  }, [supported, enabled, paused, unavailable, current, queue, say]);

  // Muting (or the host turning speech off) stops audio and drops waiting items
  useEffect(() => {
    if (enabled) return;
    cancelCurrent();
    setCurrent(null);
    setQueue([]);
    setPaused(false);
  }, [enabled, cancelCurrent]);

  // Replay progress
  useEffect(() => {
    if (current?.kind !== 'replay') return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [current]);

  const enqueue = useCallback((msg) => {
    if (!msg?.id || seen.current.has(msg.id)) return;
    seen.current.add(msg.id);
    if (!enabled) return;
    setQueue((q) => [...q, { id: msg.id, text: msg.text }]);
  }, [enabled]);

  const pause = useCallback(() => {
    setPaused(true);
    const c = currentRef.current;
    if (c?.kind === 'msg') { cancelCurrent(); setCurrent(null); setQueue((q) => [{ id: c.id, text: c.text }, ...q]); }
  }, [cancelCurrent]);

  const skip = useCallback(() => { cancelCurrent(); setCurrent(null); }, [cancelCurrent]);

  const replay = useCallback((msg) => {
    if (!supported || !msg?.text) return;
    const c = currentRef.current;
    if (c?.kind === 'msg') setQueue((q) => [{ id: c.id, text: c.text }, ...q]);
    cancelCurrent();
    setUnavailable(false);
    const item = { id: `replay-${msg.id}`, text: msg.text, kind: 'replay' };
    // Hold the slot now so the queue doesn't start another sentence, then speak once the cancel has settled
    setCurrent({ ...item, startedAt: Date.now(), estimate: Math.max(1.5, msg.text.split(/\s+/).length / 2.6) });
    const ticket = token.current;
    setTimeout(() => { if (token.current === ticket && !say(item)) setCurrent(null); }, 60);
  }, [supported, cancelCurrent, say]);

  let status = 'idle';
  if (!supported) status = 'unsupported';
  else if (unavailable) status = 'unavailable';
  else if (current?.kind === 'replay') status = 'replaying';
  else if (current) status = 'speaking';
  else if (paused) status = 'paused';
  else if (!enabled) status = 'muted';

  const elapsed = current ? Math.min(current.estimate, (Date.now() - current.startedAt) / 1000) : 0;

  return {
    status, voices, current, queued: queue.length, spokenIds, elapsed, estimate: current?.estimate || 0,
    enqueue, pause, skip, replay,
    resume: () => setPaused(false),
    clearQueue: () => setQueue([]),
    stopReplay: () => { cancelCurrent(); setCurrent(null); },
    retry: () => { setVoices(listVoices()); setUnavailable(false); },
  };
}
