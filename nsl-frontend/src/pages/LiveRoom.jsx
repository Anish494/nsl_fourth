import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { LogoMark } from '../components/Logo.jsx';
import SentenceReview from '../components/SentenceReview.jsx';
import Transcript from '../components/Transcript.jsx';
import { Badge, Modal, clock, download, initials, transcriptText } from '../components/ui.jsx';
import { CONFIG } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import { effectiveCountdown, useSettings } from '../context/SettingsContext.jsx';
import { useCamera } from '../hooks/useCamera.js';
import { useSentenceReview } from '../hooks/useSentenceReview.js';
import { findRoom } from '../services/api.js';
import { SignClient } from '../services/signClient.js';
import { listVoices, speak, startDictation, stopSpeaking } from '../services/speech.js';

const DEMO_LINES = [
  ['Ramesh K.', 'speech', 'Next, the venue booking. Who can confirm it?'],
  ['Bikash T.', 'typed', 'I can call the venue this afternoon.'],
  ['Maya G.', 'speech', 'Please share the final schedule by Friday.'],
];
const FILTERS = [['all', 'All'], ['sign', 'Sign'], ['speech', 'Speech'], ['typed', 'Typed']];

export default function LiveRoom() {
  const { code } = useParams();
  const [meeting, setMeeting] = useState(undefined);
  useEffect(() => { findRoom(code).then(setMeeting); }, [code]);
  if (meeting === undefined) return <div className="center">Loading room…</div>;
  if (!meeting) return <div className="center"><h1>Room not found</h1><p className="muted">The room may have ended, or the code is wrong.</p><Link className="btn primary" to="/join">Try another code</Link></div>;
  return <Room meeting={meeting} />;
}

function Room({ meeting }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const { settings, update } = useSettings();
  const join = useMemo(() => JSON.parse(sessionStorage.getItem('skt.join') || 'null') || {}, []);
  const name = join.name || user?.name || 'Guest';
  const mode = join.mode || 'sign';
  const isHost = !!join.host || name === meeting.host;

  const [messages, setMessages] = useState(meeting.transcript);
  const [filter, setFilter] = useState('all');
  const [draft, setDraft] = useState('');
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [hand, setHand] = useState(false);
  const [captions, setCaptions] = useState(false);
  const [status, setStatus] = useState({});
  const [notice, setNotice] = useState('');
  const [endAsk, setEndAsk] = useState(false);
  const [voices, setVoices] = useState(listVoices());
  const [elapsed, setElapsed] = useState(meeting.minutes * 60);
  const lastSpoken = useRef('');
  const dictating = useRef(null);
  const fromSpeech = useRef(false);
  const cam = useCamera(cameraOn);
  const tts = settings.tts && meeting.tts;

  const add = useCallback((text, source, edited = false) => {
    setMessages((m) => [...m, { id: `n${Date.now()}${Math.random()}`, speaker: name, time: clock(), source, text, edited }]);
  }, [name]);

  // Accepted sentences join the shared transcript and are spoken if speech output is on
  const review = useSentenceReview({
    countdown: effectiveCountdown(settings, meeting),
    onAccept: ({ text, edited }) => {
      add(text, 'sign', edited);
      lastSpoken.current = text;
      if (tts) speak(text, { voiceName: settings.voice, rate: settings.rate, volume: settings.volume });
    },
  });

  useEffect(() => {
    if (mode !== 'sign') return undefined;
    const c = new SignClient({ url: CONFIG.signWsUrl, onSentence: review.push, onStatus: setStatus });
    c.start();
    return () => c.stop();
  }, [mode, review.push]);

  useEffect(() => {
    if (!CONFIG.demo) return undefined;
    let i = 0;
    const t = setInterval(() => { const [speaker, source, text] = DEMO_LINES[i++ % DEMO_LINES.length]; setMessages((m) => [...m, { id: `d${Date.now()}`, speaker, time: clock(), source, text }]); }, 20000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { const t = setInterval(() => setElapsed((e) => e + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { const h = () => setVoices(listVoices()); window.speechSynthesis?.addEventListener('voiceschanged', h); return () => window.speechSynthesis?.removeEventListener('voiceschanged', h); }, []);
  useEffect(() => () => { dictating.current?.stop(); stopSpeaking(); }, []);

  function toggleMic() {
    if (micOn) { dictating.current?.stop(); setMicOn(false); return; }
    const d = startDictation({ onText: (t) => { fromSpeech.current = true; setDraft((x) => `${x} ${t}`.trim()); }, onError: (e) => { setNotice(`Microphone: ${e}`); setMicOn(false); } });
    if (!d) return setNotice('Speech dictation is not supported in this browser. You can type instead.');
    dictating.current = d;
    setMicOn(true);
  }

  function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    add(text, fromSpeech.current ? 'speech' : 'typed');
    fromSpeech.current = false;
    setDraft('');
  }

  const shown = filter === 'all' ? messages : messages.filter((m) => m.source === filter);
  const hh = (n) => [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((v) => String(v).padStart(2, '0')).join(':');
  const people = [
    { n: 'Ramesh K.', s: 'Speaking…', host: true }, { n: 'Sita P.', s: 'Signing · NSL' },
    { n: `${name} (You)`, s: review.head ? 'Reviewing sentence' : mode === 'sign' ? 'Signing · NSL' : mode === 'speak' ? 'Speaking' : 'Typing' },
    { n: 'Bikash T.', s: 'Typing' }, { n: 'Maya G.', s: 'Muted · listening' },
  ];
  const conf = Math.round((status.confidence || 0) * 100);
  const vis = Math.round((status.handVisibility || 0) * 100);

  return (
    <div>
      <header className="topbar" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div className="row"><LogoMark size={30} /><div><strong>{meeting.title}</strong><div className="small muted">Room {meeting.code} · {hh(elapsed)} elapsed</div></div>
          {meeting.recording && <Badge tone="red">● Transcript recording</Badge>}</div>
        <div className="row"><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(`${location.origin}/join?code=${meeting.code}`); setNotice('Invite link copied.'); }}><Icon name="link" /> Invite</button>
          <button className="btn danger sm" onClick={() => nav(user ? '/dashboard' : '/')}><Icon name="phone" /> Leave</button></div>
      </header>
      {notice && <div className="notice warn" style={{ margin: '.6rem 1rem 0' }} role="status">{notice} <button className="btn ghost sm" onClick={() => setNotice('')}>Dismiss</button></div>}
      <div className="room">
        <div className="col">
          <section className="card"><div className="row spread"><h2 style={{ margin: 0 }}>Your camera</h2><Badge tone={cameraOn ? 'teal' : ''}>{cameraOn ? 'Live' : 'Off'}</Badge></div>
            <div className="cam" style={{ marginTop: '.6rem' }}>{cameraOn && cam.status === 'ready' ? <video ref={cam.ref} autoPlay muted playsInline aria-label="Your camera" /> : <span>{!cameraOn ? 'Camera is off' : cam.status === 'denied' ? 'Camera permission was blocked' : cam.status === 'unsupported' ? 'Camera not supported' : 'Starting camera…'}</span>}<span className="tag">{name} (you)</span></div>
            <div className="row" style={{ marginTop: '.6rem' }}><button className="btn grow sm" onClick={() => setCameraOn((c) => !c)}><Icon name="video" /> Camera {cameraOn ? 'on' : 'off'}</button><button className="btn grow sm" onClick={() => { setCameraOn(false); setTimeout(() => setCameraOn(true), 150); }}>Reframe</button></div>
          </section>
          {mode === 'sign' && (
            <section className="card stack"><h2 style={{ margin: 0 }}>NSL recognition</h2>
              <p className="row" style={{ margin: 0 }}><Icon name="hand" /> <strong>{status.connection === 'closed' || status.connection === 'error' ? 'Recognition service offline' : 'Recognising signs'}</strong></p>
              {CONFIG.signWsUrl ? <p className="small muted">Connected to the recognition service.</p> : <p className="small muted">Demo recognizer (no model connected).</p>}
              <div><div className="small row spread"><span>Confidence</span><span>{conf}%</span></div><div className="meter" role="progressbar" aria-valuenow={conf} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${conf}%` }} /></div></div>
              <div><div className="small row spread"><span>Hand visibility</span><span>{vis}%</span></div><div className="meter"><i style={{ width: `${vis}%`, background: 'var(--brand)' }} /></div></div>
              {vis > 0 && vis < 80 && <p className="notice warn small">Tip: keep both hands in frame and improve the lighting on your face.</p>}
              {status.detected && <p className="small">Detected words: <strong lang="ne">{status.detected.join(' · ')}</strong></p>}
            </section>)}
        </div>

        <div className="col">
          <section className="card"><div className="row spread"><div><h2 style={{ margin: 0 }}>Shared transcript</h2><span className="small muted">Only accepted messages appear here</span></div>
            <div className="chips" role="group" aria-label="Filter transcript">{FILTERS.map(([k, l]) => <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div></div>
            <div style={{ maxHeight: 340, overflow: 'auto', marginTop: '.6rem' }}><Transcript messages={shown} autoScroll /></div>
            {captions && messages.length > 0 && <p className="notice" style={{ fontSize: '1.3rem', marginTop: '.6rem' }} aria-live="polite"><strong>{messages.at(-1).speaker}:</strong> {messages.at(-1).text}</p>}
          </section>
          {mode === 'sign' && <SentenceReview r={review} />}
          <section className="card stack">
            <div className="row spread"><label className="row" style={{ margin: 0 }}><input type="checkbox" checked={settings.tts} onChange={(e) => update({ tts: e.target.checked })} disabled={!meeting.tts} /> <Icon name="volume" /> Speak accepted sentences</label>
              <span className="row"><button className="btn sm" onClick={() => stopSpeaking()} aria-label="Stop speaking"><Icon name="x" /></button><button className="btn primary sm" onClick={() => lastSpoken.current && speak(lastSpoken.current, { voiceName: settings.voice, rate: settings.rate, volume: settings.volume })} disabled={!lastSpoken.current}><Icon name="replay" /> Replay last</button></span></div>
            {!meeting.tts && <p className="small muted">The host turned text-to-speech off for this meeting.</p>}
            <div className="row"><select aria-label="Voice" style={{ width: 240 }} value={settings.voice} onChange={(e) => update({ voice: e.target.value })}><option value="">Automatic (Nepali if available)</option>{voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}</select>
              <label className="row small" style={{ margin: 0 }}>Speed {settings.rate.toFixed(1)}× <input type="range" min="0.6" max="1.6" step="0.1" value={settings.rate} onChange={(e) => update({ rate: Number(e.target.value) })} /></label>
              <label className="row small" style={{ margin: 0 }}>Volume <input type="range" min="0" max="1" step="0.05" value={settings.volume} onChange={(e) => update({ volume: Number(e.target.value) })} /></label></div>
          </section>
          <form className="row" onSubmit={send}>
            <input type="text" className="grow" aria-label="Type a message to the room" placeholder={micOn ? 'Listening… edit the text, then send' : 'Type a message to the room…'} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className="btn primary" aria-label="Send message" disabled={!draft.trim()}><Icon name="send" /></button>
          </form>
        </div>

        <div className="col">
          <section className="card"><h2>Participants ({people.length})</h2>
            {people.map((p) => <div className="row" key={p.n} style={{ padding: '.35rem 0' }}><span className="avatar">{initials(p.n)}</span><div className="grow"><strong className="small">{p.n}</strong> {p.host && <Badge>Host</Badge>}<br /><span className="small muted">{p.s}</span></div></div>)}
          </section>
          <section className="card stack"><h2 style={{ margin: 0 }}>Meeting controls</h2>
            <div className="ctrls">
              <button className="btn" aria-pressed={micOn} onClick={toggleMic}><Icon name="mic" />Mic</button>
              <button className="btn" aria-pressed={cameraOn} onClick={() => setCameraOn((c) => !c)}><Icon name="video" />Camera</button>
              <button className="btn" aria-pressed={hand} onClick={() => setHand((h) => !h)}><Icon name="hand" />{hand ? 'Lower' : 'Raise'}</button>
              <button className="btn" aria-pressed={captions} onClick={() => setCaptions((c) => !c)}><Icon name="caption" />Captions</button>
              <button className="btn" onClick={() => update({ textSize: { md: 'lg', lg: 'xl', xl: 'md' }[settings.textSize] })}><Icon name="size" />Text size</button>
              <a className="btn" href="/settings" target="_blank" rel="noreferrer"><Icon name="cog" />Settings</a>
            </div>
            <button className="btn" onClick={() => download(`${meeting.title}.txt`, transcriptText(meeting, messages))}><Icon name="download" /> Export transcript</button>
            {isHost && <button className="btn danger" onClick={() => setEndAsk(true)}>End meeting for all</button>}
          </section>
        </div>
      </div>
      {endAsk && <Modal title="End the meeting for everyone?" onClose={() => setEndAsk(false)} actions={<><button className="btn" onClick={() => setEndAsk(false)}>Cancel</button><button className="btn danger" onClick={() => nav('/dashboard')}>End meeting</button></>}><p>Everyone will be removed from the room. The transcript stays in History.</p></Modal>}
    </div>
  );
}
