import { useCallback, useEffect, useRef, useState } from 'react';
import { uid } from '../components/ui.jsx';

export const UNDO_MS = 8000;

/*
  Private sentence review (page 20).

  Rules
  - Every sentence gets its own id (also used as the server clientId), so pending sentences never overwrite one another.
  - Only the first sentence counts down. Editing any sentence pauses the countdown; Cancel edit resumes it where it stopped.
  - The server is the authority: a sentence leaves the queue only after onAccept (the API call) succeeds.
    If the call fails, the sentence stays here, marked as failed, and nothing was shared.
  - Undo after Reject is allowed for UNDO_MS, and only while no other sentence has been accepted since
    (an accepted sentence supersedes it). Undo puts the sentence back where it was, with a fresh countdown.
  - Recovery: the queue is kept in sessionStorage. Sentences restored after a reload or reconnect are first checked
    against the server (validate), dropped if they were already shared, and otherwise come back for manual review
    with no countdown. Nothing restored is ever sent automatically.
  - countdown 0 means manual accept only. `paused` (for example while offline) stops the countdown.
  - revise(id, changes) replaces a sentence after the signer picks another word or option; it keeps the
    sentence in its place and, for the first one, starts the countdown again so the new text can be read.
*/
export function useSentenceReview({ countdown, onAccept, paused = false, storageKey, validate }) {
  const [queue, setQueue] = useState([]);
  const [editing, setEditing] = useState(null); // { id, draft }
  const [remaining, setRemaining] = useState(countdown);
  const [outcome, setOutcome] = useState(null);
  const queueRef = useRef(queue);
  const acceptRef = useRef(onAccept);
  const autoFired = useRef(null);
  const outcomeRef = useRef(outcome);
  outcomeRef.current = outcome;
  queueRef.current = queue;
  acceptRef.current = onAccept;

  const head = queue[0];
  const auto = countdown > 0;
  const counting = !!head && auto && head.status === 'pending' && !head.restored && !editing && !paused;

  // Read what was saved before this mount; read once so the save effect below can't erase it first
  const [saved] = useState(() => {
    if (!storageKey) return [];
    try { return JSON.parse(sessionStorage.getItem(storageKey)) || []; } catch { return []; }
  });

  // Restore saved sentences once, after checking which ones the server already has
  useEffect(() => {
    if (!saved.length) return undefined;
    let cancelled = false;
    (async () => {
      const keep = [];
      for (const item of saved) {
        const shared = validate ? await validate(item.id).catch(() => false) : false;
        if (!shared) keep.push({ ...item, status: 'pending', restored: true, error: null });
      }
      if (!cancelled && keep.length) setQueue((q) => [...keep.filter((k) => !q.some((x) => x.id === k.id)), ...q]);
    })();
    return () => { cancelled = true; };
  }, [storageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!storageKey) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify(queue.map(({ id, text, original, confidence, words, units, options, build }) => ({ id, text, original, confidence, words, units, options, build })))); } catch { /* ignore */ }
  }, [queue, storageKey]);

  // A new head, a revised head (or a changed countdown) starts a full countdown
  useEffect(() => { setRemaining(countdown); }, [head?.id, head?.version, countdown]);

  useEffect(() => {
    if (!counting) return undefined;
    const t = setInterval(() => setRemaining((r) => Math.max(0, +(r - 0.1).toFixed(1))), 100);
    return () => clearInterval(t);
  }, [counting]);

  const patch = (id, changes) => setQueue((q) => q.map((x) => (x.id === id ? { ...x, ...changes } : x)));

  const accept = useCallback(async (id, { auto: isAuto = false, text, edited = false } = {}) => {
    const item = queueRef.current.find((x) => x.id === id);
    if (!item || item.status === 'sending') return false;
    const finalText = (text ?? item.text).trim();
    if (!finalText) return false;
    patch(id, { status: 'sending', error: null });
    try {
      const message = await acceptRef.current({ clientId: id, text: finalText, confidence: item.confidence, words: item.words, auto: isAuto, edited: edited || item.edited || false });
      setQueue((q) => q.filter((x) => x.id !== id));
      setEditing((e) => (e?.id === id ? null : e));
      setOutcome({ type: 'accepted', item: { ...item, text: finalText }, message, auto: isAuto, at: Date.now() });
      return true;
    } catch (err) {
      patch(id, { status: 'error', error: err.message || 'Could not send' });
      return false;
    }
  }, []);

  // Auto-accept when the countdown reaches zero (once per sentence)
  useEffect(() => {
    if (counting && remaining <= 0 && autoFired.current !== head.id) {
      autoFired.current = head.id;
      accept(head.id, { auto: true });
    }
  }, [remaining, counting, head, accept]);

  // Rejected feedback disappears when the undo window closes
  useEffect(() => {
    if (outcome?.type !== 'rejected') return undefined;
    const t = setTimeout(() => setOutcome((o) => (o === outcome ? null : o)), UNDO_MS);
    return () => clearTimeout(t);
  }, [outcome]);

  const reject = useCallback((id) => {
    const index = queueRef.current.findIndex((x) => x.id === id);
    if (index < 0) return;
    const item = queueRef.current[index];
    setQueue((q) => q.filter((x) => x.id !== id));
    setEditing((e) => (e?.id === id ? null : e));
    setOutcome({ type: 'rejected', item, index, at: Date.now() });
  }, []);

  const undo = useCallback(() => {
    const o = outcomeRef.current;
    if (o?.type !== 'rejected' || Date.now() - o.at > UNDO_MS) return;
    setQueue((q) => {
      if (q.some((x) => x.id === o.item.id)) return q;
      const next = [...q];
      next.splice(Math.min(o.index, next.length), 0, { ...o.item, status: 'pending', error: null });
      return next;
    });
    setOutcome(null);
  }, []);

  const acceptAll = useCallback(async () => {
    setEditing(null);
    for (const item of [...queueRef.current]) {
      // eslint-disable-next-line no-await-in-loop
      const ok = await accept(item.id);
      if (!ok) break; // stop at the first failure so order is kept
    }
  }, [accept]);

  return {
    queue, head, remaining, auto, counting, outcome, editing,
    progress: auto && countdown ? remaining / countdown : 1,
    push: useCallback((s) => setQueue((q) => [...q, { id: uid(), original: s.text, status: 'pending', error: null, version: 0, ...s }]), []),
    // A rebuilt sentence replaces the old one in place (not while it is being sent)
    revise: useCallback((id, changes) => setQueue((q) => q.map((x) => (x.id === id && x.status !== 'sending'
      ? { ...x, ...changes, original: changes.text ?? x.original, status: 'pending', error: null, version: (x.version || 0) + 1 }
      : x))), []),
    accept, reject, undo, acceptAll,
    canUndo: outcome?.type === 'rejected' && Date.now() - outcome.at <= UNDO_MS,
    startEdit: (id) => { const item = queueRef.current.find((x) => x.id === id); if (item) setEditing({ id, draft: item.text }); },
    setDraft: (draft) => setEditing((e) => (e ? { ...e, draft } : e)),
    cancelEdit: () => setEditing(null),
    // Saving the first sentence sends it; saving a queued one only updates its text
    saveEdit: async () => {
      if (!editing) return;
      const text = editing.draft.trim();
      if (!text) return;
      if (queueRef.current[0]?.id === editing.id) await accept(editing.id, { text, edited: true });
      else { patch(editing.id, { text, edited: true }); setEditing(null); }
    },
    dismissOutcome: () => setOutcome(null),
    clear: () => { setQueue([]); setEditing(null); setOutcome(null); if (storageKey) try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ } },
  };
}


