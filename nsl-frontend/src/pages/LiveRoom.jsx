import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { LogoMark } from '../components/Logo.jsx';
import RecognitionPanel from '../components/RecognitionPanel.jsx';
import SentenceReview from '../components/SentenceReview.jsx';
import TranscriptTools from '../components/TranscriptTools.jsx';
import VoicePanel from '../components/VoicePanel.jsx';
import { ConnectionBanner, EndMeetingDialog, LeaveDialog, OfflineCard } from '../components/lifecycle.jsx';
import { Badge, copyText, download, initials, transcriptText, uid } from '../components/ui.jsx';
import { CONFIG } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import { effectiveCountdown, useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useCamera } from '../hooks/useCamera.js';
import { useConnection } from '../hooks/useConnection.js';
import { useSentenceReview } from '../hooks/useSentenceReview.js';
import { useShortcuts } from '../hooks/useShortcuts.js';
import { useVoiceQueue } from '../hooks/useVoiceQueue.js';
import { useT } from '../i18n/index.jsx';
import { deleteMessage, editMessage, endMeeting, findRoom, getMeeting, hasClientMessage, postMessage } from '../services/api.js';
import { DEFAULT_OPTIONS, buildSentence } from '../services/sentence.js';
import { SignClient, signSocketUrl } from '../services/signClient.js';
import { toLine } from '../services/adapters.js';
import { isReal } from '../services/backend.js';
import { pinFor } from '../services/creds.js';
import { wsUrl } from '../services/http.js';
import { getToken } from '../services/session.js';
import { useLandmarks } from '../sign/useLandmarks.js';
import { clearLandmarks, drawLandmarks } from '../sign/drawLandmarks.js';
import { startDictation } from '../services/speech.js';

// The server ends a sentence after a pause (sentence_end). This is only a fallback, for the demo recognizer and older servers.
const FALLBACK_PAUSE_MS = 3000;
const isSign = (u) => u.kind !== 'join' && u.kind !== 'space';
const DEMO_LINES = [
  ['Ramesh K.', 'speech', 'Next, the venue booking. Who can confirm it?'],
  ['Sita P.', 'sign', 'I can call the venue this afternoon.'],
  ['Maya G.', 'typed', 'Please share the final schedule by Friday.'],
];
const MODE_TEXT = { sign: 'Signing · NSL', speech: 'Speaking', typed: 'Typing', listening: 'Listening' };
const mergeById = (prev, fresh) => {
  const map = new Map(prev.map((m) => [m.id, m]));
  fresh.forEach((m) => map.set(m.id, m));
  return [...map.values()];
};

export default function LiveRoom() {
  const { code } = useParams();
  const [meeting, setMeeting] = useState(undefined);
  useEffect(() => { findRoom(code).then(setMeeting); }, [code]);
  if (meeting === undefined) return <div className="center" aria-busy="true">Loading room…</div>;
  if (!meeting) {
    return (
      <main className="center sys-page" id="main">
        <img src="/sanketsetu-mark.svg" width="56" height="56" alt="" style={{ margin: '0 auto' }} />
        <h1>Room not found</h1>
        <p className="muted">The meeting may have ended, or the code is wrong.</p>
        <div className="row" style={{ justifyContent: 'center' }}><Link className="btn primary" to="/join">Try another code</Link><Link className="btn" to="/public">Public meetings</Link></div>
      </main>
    );
  }
  return <Room initial={meeting} />;
}

function Room({ initial }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const { settings, update } = useSettings();
  const { t } = useT();
  const { toast, announce } = useToast();
  const join = useMemo(() => { try { return JSON.parse(sessionStorage.getItem('skt.join')) || {}; } catch { return {}; } }, []);
  const name = join.name || user?.name || 'Guest';
  const mode = join.mode || 'sign';
  // Permissions come from the signed-in account; a guest is always a plain participant
  const canModerate = !!join.host || (!!user && (initial.myRole === 'host' || initial.myRole === 'moderator'));

  const [meeting, setMeeting] = useState(initial);
  const [messages, setMessages] = useState(initial.transcript);
  const [draft, setDraft] = useState('');
  const [cameraOn, setCameraOn] = useState(mode !== 'type');
  const [micOn, setMicOn] = useState(false);
  const [hand, setHand] = useState(false);
  const [captions, setCaptions] = useState(false);
  const [lastMine, setLastMine] = useState(null);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [endAsk, setEndAsk] = useState(false);
  const [ending, setEnding] = useState(false);
  const [elapsed, setElapsed] = useState(meeting.minutes * 60);
  const [signKey, setSignKey] = useState(0);
  const [rec, setRec] = useState({ connection: null, state: 'tracking', confidence: 0, handVisibility: 0, hands: {}, units: [], composing: false, endAt: 0 });
  const recRef = useRef(rec);
  recRef.current = rec;
  const building = useRef(false);
  const dictating = useRef(null);
  const fromSpeech = useRef(false);
  const composer = useRef(null);
  const client = useRef(null);
  const handsSeenAt = useRef(0);
  const overlay = useRef(null); // canvas over the camera preview for the pose and hand skeleton
  const lastStateAt = useRef(0);
  // With a URL: MediaPipe on the camera → FastAPI sign socket; without: scripted demo.
  // Demo rooms (mock data) don't exist on the backend, so they always use the scripted demo,
  // unless a backend meeting number was entered on the Join page.
  const realMode = !!CONFIG.signWsUrl && (isReal(initial.id) || !!join.signMeeting);

  const upsert = useCallback((msg) => setMessages((list) => (list.some((m) => m.id === msg.id) ? list.map((m) => (m.id === msg.id ? msg : m)) : [...list, msg])), []);

  const conn = useConnection({ onRestore: async () => { const fresh = await getMeeting(meeting.id); if (fresh) setMessages((prev) => mergeById(prev, fresh.transcript)); } });
  const offline = !conn.online;
  const camera = useCamera(cameraOn && mode !== 'type');

  const voice = useVoiceQueue({ enabled: meeting.tts && settings.tts, voiceName: settings.voice, voiceLang: settings.voiceLang, rate: settings.rate, volume: settings.volume });
  const voiceLabel = settings.voice || (settings.voiceLang === 'ne' ? 'Nepali voice' : 'English voice');

  // Accepted sentences go to the server first; only the server's copy enters the transcript and the voice queue
  const review = useSentenceReview({
    countdown: effectiveCountdown(settings, meeting),
    paused: offline,
    storageKey: `skt.review.${meeting.code}`,
    validate: (clientId) => hasClientMessage(meeting.id, clientId),
    onAccept: async ({ clientId, text, auto, edited }) => {
      const msg = await postMessage(meeting.id, { text, source: 'sign', speaker: name, clientId, autoAccepted: auto, edited });
      upsert(msg);
      setLastMine(msg);
      voice.enqueue(msg);
      announce(auto ? 'Sentence auto-accepted and shared.' : 'Sentence accepted and shared.');
      return msg;
    },
  });

  useEffect(() => { if (review.outcome?.type === 'rejected') announce('Sentence rejected. It was not shared.'); }, [review.outcome, announce]);
  useEffect(() => {
    if (conn.status === 'offline') announce('Connection lost. Pending sentences are kept on this device.');
    if (conn.status === 'restored') announce('Back online. Transcript synced.');
  }, [conn.status, announce]);

  /* ---- Sign recognition: signs and letters, in signing order → (pause) → one sentence → private review ---- */
  // Nothing is asked per sign: the signer reviews the finished sentence once (accept, edit or reject).
  const onSignEvent = useCallback((e) => {
    if (e.type === 'connection') setRec((r) => ({ ...r, connection: e.connection, reason: e.reason || '' }));
    else if (e.type === 'state') setRec((r) => ({ ...r, state: e.state, confidence: e.confidence ?? r.confidence, handVisibility: e.handVisibility ?? r.handVisibility, hands: e.hands ?? r.hands }));
    else if (e.type === 'word') {
      if (e.noise) return; // too unclear to be a sign: left out (the builder would drop it anyway)
      const unit = {
        id: uid(), kind: e.kind === 'letter' ? 'letter' : 'word', label: e.top3?.[0]?.label || e.word, text: e.text,
        conf: e.confidence, top3: e.top3 || [], accepted: !!e.accepted, t0: e.t0, t1: e.t1,
      };
      setRec((r) => ({ ...r, units: [...r.units, unit], changedAt: Date.now() }));
    } else if (e.type === 'sentenceEnd') setRec((r) => ({ ...r, endAt: Date.now() }));
    else if (e.type === 'sentence') review.push({ text: e.text, confidence: e.confidence ?? 0.8 });
  }, [review.push]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Recognition needs the camera: nothing is recognised while permission is pending or blocked
    if (mode !== 'sign' || !cameraOn || camera.status !== 'ready') return undefined;
    const url = signSocketUrl(realMode ? CONFIG.signWsUrl : '', { meeting: join.signMeeting || meeting.id, pin: join.signPin || pinFor(join.signMeeting || meeting.id), token: realMode ? getToken() : '' });
    const c = new SignClient({ url, onEvent: onSignEvent });
    client.current = c;
    setRec((r) => ({ ...r, connection: null, reason: '', units: [] }));
    c.start();
    return () => { c.stop(); client.current = null; };
  }, [mode, cameraOn, camera.status, signKey, onSignEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real mode: every processed camera frame becomes 291 landmark values sent to the sign socket.
  // Hand presence is worked out here, so "hands lost" shows without waiting for the server.
  const landmarks = useLandmarks({
    videoRef: camera.videoRef,
    active: realMode && mode === 'sign' && cameraOn && camera.status === 'ready',
    restartKey: signKey,
    onFrame: (t, features, hands, bodyAndHands) => {
      client.current?.sendLandmarks(t, features);
      drawLandmarks(overlay.current, camera.videoRef.current, bodyAndHands);
      const now = performance.now();
      if (hands.left || hands.right) handsSeenAt.current = now;
      if (now - lastStateAt.current < 250) return;
      lastStateAt.current = now;
      const lost = now - handsSeenAt.current > 1200;
      setRec((r) => ({ ...r, state: lost ? 'handsLost' : 'tracking', hands, handVisibility: hands.left && hands.right ? 1 : hands.left || hands.right ? 0.6 : 0 }));
    },
  });
  useEffect(() => { if (landmarks.status !== 'running') clearLandmarks(overlay.current); }, [landmarks.status]);

  // One sentence from everything signed so far. Signs that arrive while it is being built wait for the next one.
  const finishSentence = useCallback(async () => {
    const units = recRef.current.units;
    if (building.current || !units.some(isSign)) return;
    building.current = true;
    setRec((r) => ({ ...r, composing: true }));
    try {
      const build = await buildSentence(units, DEFAULT_OPTIONS);
      if (build.text) {
        const words = units.filter(isSign).map((u) => u.label);
        review.push({ text: build.text, confidence: build.confidence, words, units, options: DEFAULT_OPTIONS, build });
      }
    } catch (err) {
      toast({ tone: 'error', message: `Couldn't form the sentence: ${err.message}` });
    } finally {
      building.current = false;
      setRec((r) => ({ ...r, composing: false, units: r.units.slice(units.length) }));
    }
  }, [review.push, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server says the sentence is over (a long pause)
  useEffect(() => { if (rec.endAt) finishSentence(); }, [rec.endAt, finishSentence]);

  // Fallback: no sentence_end from the server for a while after the last sign
  useEffect(() => {
    if (!rec.units.some(isSign) || rec.composing) return undefined;
    const timer = setTimeout(finishSentence, FALLBACK_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [rec.units, rec.composing, finishSentence]);

  // Markers the signer adds while fingerspelling
  const addMarker = (kind) => setRec((r) => (r.units.at(-1)?.kind === 'letter' ? { ...r, units: [...r.units, { id: uid(), kind }] } : r));
  const clearSigns = () => setRec((r) => ({ ...r, units: [] }));
  const typeInstead = () => composer.current?.focus();

  /* ---- Backend meetings: everyone's messages and changes arrive over the meeting socket ---- */
  const onLive = useRef(null);
  onLive.current = (ev) => {
    if (ev.type === 'message' || ev.type === 'message_updated') {
      const line = toLine(ev);
      upsert(line);
      // The host already speaks their own sentences when accepting them; everyone else hears signed lines here
      if (ev.type === 'message' && line.source === 'sign' && !canModerate) voice.enqueue(line);
    } else if ((ev.type === 'meeting_ended' || ev.type === 'meeting_deleted') && !canModerate) {
      review.clear();
      toast({ message: 'The host ended the meeting.' });
      nav(user ? '/dashboard' : '/');
    } else if (['participant_added', 'participant_renamed', 'participant_removed', 'speaker_changed', 'meeting_updated'].includes(ev.type)) {
      onLive.refresh?.();
    }
  };
  useEffect(() => {
    if (!isReal(meeting.id)) return undefined;
    let socket = null;
    let retry = null;
    let closed = false;
    // Reloads people and catches up on messages missed while the socket was down
    onLive.refresh = async () => {
      const fresh = await getMeeting(meeting.id).catch(() => null);
      if (closed || !fresh) return;
      setMeeting(fresh);
      setMessages((prev) => mergeById(prev, fresh.transcript));
    };
    const connect = () => {
      socket = new WebSocket(wsUrl(`/ws/meetings/${meeting.id}`));
      socket.onopen = () => onLive.refresh();
      socket.onmessage = (e) => { try { onLive.current(JSON.parse(e.data)); } catch { /* not JSON */ } };
      socket.onclose = (e) => { if (!closed && e.code !== 4404) retry = setTimeout(connect, 2000); };
    };
    connect();
    return () => { closed = true; clearTimeout(retry); socket?.close(); };
  }, [meeting.id]);

  /* ---- Demo participants (VITE_DEMO), only in demo rooms ---- */
  useEffect(() => {
    if (!CONFIG.demo || isReal(meeting.id)) return undefined;
    let i = 0;
    const timer = setInterval(async () => {
      const [speaker, source, text] = DEMO_LINES[i++ % DEMO_LINES.length];
      try { const msg = await postMessage(meeting.id, { text, source, speaker, clientId: uid() }); upsert(msg); if (source === 'sign') voice.enqueue(msg); } catch { /* offline */ }
    }, 25000);
    return () => clearInterval(timer);
  }, [meeting.id, upsert]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const timer = setInterval(() => setElapsed((e) => e + 1), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => () => dictating.current?.stop(), []);

  useShortcuts({
    A: () => review.head && !offline && review.accept(review.head.id),
    E: () => review.head && review.startEdit(review.head.id),
    R: () => review.head && review.reject(review.head.id),
    'Shift+R': () => lastMine && voice.replay(lastMine),
    J: () => addMarker('join'),
  }, settings.shortcuts && mode === 'sign');

  function toggleMic() {
    if (micOn) { dictating.current?.stop(); setMicOn(false); return; }
    const d = startDictation({
      lang: settings.language === 'en' ? 'en-US' : 'ne-NP',
      onText: (text) => { fromSpeech.current = true; setDraft((x) => `${x} ${text}`.trim()); },
      onError: (err) => { toast({ tone: 'error', message: `Microphone: ${err}` }); setMicOn(false); },
    });
    if (!d) { toast({ tone: 'error', message: 'Speech dictation is not supported in this browser. You can type instead.' }); return; }
    dictating.current = d;
    setMicOn(true);
  }

  async function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    try {
      const msg = await postMessage(meeting.id, { text, source: fromSpeech.current ? 'speech' : 'typed', speaker: name, clientId: uid() });
      upsert(msg);
      fromSpeech.current = false;
      setDraft('');
    } catch (err) {
      toast({ tone: 'error', message: err.message });
    }
  }

  const transcriptAction = (fn) => async (...args) => {
    try { upsert(await fn(...args)); return true; } catch (err) { toast({ tone: 'error', message: err.message }); return false; }
  };
  const onEdit = transcriptAction((id, text) => editMessage(meeting.id, id, { text }, name));
  const onChangeSpeaker = transcriptAction((id, speaker) => editMessage(meeting.id, id, { speaker }, name));
  const onDelete = transcriptAction((id) => deleteMessage(meeting.id, id, name));

  function leave() {
    review.clear();
    dictating.current?.stop();
    nav(user ? '/dashboard' : '/');
  }

  async function endForAll() {
    setEnding(true);
    try {
      await endMeeting(meeting.id);
      review.clear();
      toast({ message: 'Meeting ended. The transcript is saved and stays private.' });
      nav(user ? `/history/${meeting.id}` : '/');
    } catch (err) {
      setEnding(false);
      toast({ tone: 'error', message: err.message });
    }
  }

  const hh = (n) => [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((v) => String(v).padStart(2, '0')).join(':');
  const valid = messages.filter((m) => !m.removed);
  const latest = valid.at(-1);

  return (
    <div>
      <a className="skip" href="#transcript">{t('common.skipTranscript')}</a>
      <header className="topbar" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div className="row"><LogoMark size={30} /><div><strong>{meeting.title}</strong><div className="small muted">Room {meeting.code} · {hh(elapsed)} elapsed</div></div>
          {meeting.recording && <Badge tone="red">● Transcript recording</Badge>}
          {offline && <Badge tone="amber"><Icon name="wifiOff" size={12} /> Offline</Badge>}
        </div>
        <div className="row">
          <button className="btn sm" onClick={async () => toast(await copyText(`${location.origin}/join?code=${meeting.code}`) ? { message: 'Invite link copied.' } : { tone: 'error', message: "Couldn't copy the link." })}><Icon name="link" /> {t('room.invite')}</button>
          <button className="btn danger sm" onClick={() => setLeaveAsk(true)}><Icon name="phone" /> {t('room.leave')}</button>
        </div>
      </header>

      {(conn.status === 'reconnecting' || conn.status === 'restored') && <div style={{ margin: '.6rem 1rem 0' }}><ConnectionBanner conn={conn} /></div>}

      <main id="main" className="room">
        <div className="col">
          {mode === 'sign' ? (
            <RecognitionPanel camera={camera} cameraOn={cameraOn} name={name} overlayRef={overlay}
              rec={landmarks.status === 'error'
                ? { ...rec, connection: 'error', reason: `Hand tracking couldn't start (${landmarks.error}). Check your internet connection: MediaPipe loads from a CDN.` }
                : { ...rec, engine: realMode ? landmarks.status : 'demo', fps: landmarks.fps }}
              onTypeInstead={typeInstead} onRetry={() => setSignKey((k) => k + 1)}
              onJoin={() => addMarker('join')} onSpace={() => addMarker('space')} onFinish={finishSentence} onClearSigns={clearSigns} />
          ) : (
            <section className="card"><div className="row spread"><h2 style={{ margin: 0 }}>Your camera</h2><Badge tone={camera.status === 'ready' ? 'teal' : ''}>{camera.status === 'ready' ? 'Live' : 'Off'}</Badge></div>
              <div className="cam-state" style={{ marginTop: '.6rem' }}>{camera.status === 'ready' ? <video ref={camera.ref} autoPlay muted playsInline aria-label="Your camera preview" /> : <span>{mode === 'type' ? 'Camera is not needed for typing' : camera.status === 'prompt' ? <button className="btn primary" onClick={camera.request}>Allow camera</button> : 'Camera is off'}</span>}</div>
            </section>
          )}
          <OfflineCard conn={conn} pending={review.queue.length} />
          <div className="row"><button className="btn grow sm" aria-pressed={cameraOn} onClick={() => setCameraOn((c) => !c)} disabled={mode === 'type'}><Icon name={cameraOn ? 'video' : 'videoOff'} /> Camera {cameraOn ? 'on' : 'off'}</button>
            <button className="btn grow sm" onClick={() => { setCameraOn(false); setTimeout(() => setCameraOn(true), 150); }} disabled={!cameraOn}>Reframe</button></div>
        </div>

        <div className="col">
          <section className="card">
            <div><h2 style={{ margin: 0 }}>{t('room.transcript')}</h2><span className="small muted">{t('room.onlyAccepted')}</span></div>
            <div style={{ marginTop: '.6rem' }}>
              <TranscriptTools messages={messages} people={meeting.people.map((p) => p.name)} autoScroll maxHeight={340} listId="transcript"
                canEdit={(m) => m.speaker === name || canModerate} canReattribute={canModerate} canSeeHistory={canModerate}
                onEdit={onEdit} onChangeSpeaker={onChangeSpeaker} onDelete={onDelete} />
            </div>
            {captions && latest && <p className="notice" style={{ fontSize: '1.3rem', marginTop: '.6rem' }} aria-live="polite"><strong>{latest.speaker}:</strong> {latest.text}</p>}
          </section>

          {mode === 'sign' && (
            <SentenceReview r={review} offline={offline} voiceLabel={voiceLabel} spokenIds={voice.spokenIds}
              onEditMessage={onEdit} onReplay={(msg) => voice.replay(msg)} />
          )}
          {mode === 'sign' && settings.shortcuts && (
            <div className="shortcuts" aria-label="Keyboard shortcuts">
              <div><span className="kbd">A</span> Accept</div><div><span className="kbd">E</span> Edit</div><div><span className="kbd">R</span> Reject</div><div><span className="kbd">Shift+R</span> Replay</div><div><span className="kbd">J</span> Join letters</div>
            </div>
          )}

          <VoicePanel v={voice} hostDisabled={!meeting.tts} lastMessage={lastMine || valid.filter((m) => m.source === 'sign').at(-1)} />

          <form className="row" onSubmit={send}>
            <label htmlFor="composer" className="sr-only">{t('room.typeMessage')}</label>
            <input id="composer" ref={composer} type="text" className="grow" placeholder={offline ? 'Offline. Messages can be sent when you reconnect.' : micOn ? 'Listening… edit the text, then send' : t('room.typeMessage')} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className="btn primary" aria-label="Send message" disabled={!draft.trim() || offline}><Icon name="send" /></button>
          </form>
        </div>

        <div className="col">
          <section className="card">
            <div className="row spread"><h2 style={{ margin: 0 }}>{t('room.participants')} ({meeting.people.length})</h2>{canModerate && user && <Link to={`/meetings/${meeting.id}/participants`} className="small">{t('room.manage')}</Link>}</div>
            <ul style={{ listStyle: 'none', padding: 0, margin: '.5rem 0 0' }}>
              {meeting.people.map((p) => {
                const me = p.me || p.name === name;
                const status = me ? (review.head ? 'Reviewing sentence' : MODE_TEXT[mode === 'speak' ? 'speech' : mode === 'type' ? 'typed' : 'sign']) : p.mutedByHost ? 'Muted · listening' : MODE_TEXT[p.mode];
                return (
                  <li className="row" key={p.id} style={{ padding: '.35rem 0', flexWrap: 'nowrap' }}>
                    <span className="avatar" aria-hidden="true">{initials(p.name)}</span>
                    <div className="grow"><strong className="small">{p.name}{me && ' (You)'}</strong> {p.role === 'host' && <Badge>Host</Badge>}{me && hand && <Badge tone="amber"><Icon name="hand" size={12} /> Hand raised</Badge>}<br /><span className="small muted">{status}</span>
                      {p.voiceRep?.status === 'accepted' && <span className="small muted" style={{ display: 'block' }}>Voice: {meeting.people.find((x) => x.id === p.voiceRep.byId)?.name} (agreed)</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="card stack"><h2 style={{ margin: 0 }}>{t('room.controls')}</h2>
            <div className="ctrls">
              <button className="btn" aria-pressed={micOn} onClick={toggleMic}><Icon name={micOn ? 'mic' : 'micOff'} />Mic</button>
              <button className="btn" aria-pressed={cameraOn} disabled={mode === 'type'} onClick={() => setCameraOn((c) => !c)}><Icon name="video" />Camera</button>
              <button className="btn" aria-pressed={hand} onClick={() => { setHand((h) => !h); announce(hand ? 'Hand lowered.' : 'Hand raised.'); }}><Icon name="hand" />{hand ? 'Lower' : 'Raise'}</button>
              <button className="btn" aria-pressed={captions} onClick={() => setCaptions((c) => !c)}><Icon name="caption" />Captions</button>
              <button className="btn" onClick={() => update({ textSize: { md: 'lg', lg: 'xl', xl: 'md' }[settings.textSize] })} aria-label={`Text size, now ${settings.textSize === 'md' ? 'normal' : settings.textSize === 'lg' ? 'large' : 'extra large'}`}><Icon name="size" />Text size</button>
              <a className="btn" href="/settings" target="_blank" rel="noreferrer"><Icon name="cog" />Settings</a>
            </div>
            <button className="btn" onClick={() => download(`${meeting.title}.txt`, transcriptText(meeting, messages))}><Icon name="download" /> Export transcript</button>
            {canModerate && <button className="btn danger" onClick={() => setEndAsk(true)}>{t('room.endAll')}</button>}
          </section>
        </div>
      </main>

      {leaveAsk && <LeaveDialog code={meeting.code} pending={review.queue.length} onStay={() => setLeaveAsk(false)} onLeave={leave} />}
      {endAsk && <EndMeetingDialog count={meeting.people.length} busy={ending} onCancel={() => setEndAsk(false)} onEnd={endForAll} />}
    </div>
  );
}


