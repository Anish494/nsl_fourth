import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Field } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useCamera } from '../hooks/useCamera.js';
import { CODE_PATTERN, findRoom } from '../services/api.js';

const MODES = [['sign', 'hand', 'Sign'], ['speak', 'mic', 'Speak'], ['type', 'keyboard', 'Type']];

export default function JoinMeeting() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [f, setF] = useState({ code: params.get('code') || '', name: user?.name || '', mode: 'sign' });
  const [error, setError] = useState('');
  const [state, setState] = useState('idle'); // idle | checking | waiting
  const [mic, setMic] = useState('Permission needed');
  const cam = useCamera(f.mode === 'sign' || f.mode === 'speak');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (f.code && !CODE_PATTERN.test(f.code.trim().toUpperCase())) return; setError(''); }, [f.code]);

  async function checkMic() {
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); setMic('Ready'); } catch { setMic('Blocked or unavailable'); }
  }

  async function join(e) {
    e.preventDefault();
    const code = f.code.trim().toUpperCase();
    if (!CODE_PATTERN.test(code)) return setError("Codes look like SKT-4821.");
    if (!f.name.trim()) return setError('Enter a display name.');
    setState('checking');
    const room = await findRoom(code);
    if (!room) { setState('idle'); return setError("We couldn't find that room. Check the code and try again."); }
    sessionStorage.setItem('skt.join', JSON.stringify({ name: f.name.trim(), mode: f.mode }));
    if (room.visibility === 'private') { setState('waiting'); await new Promise((r) => setTimeout(r, 1500)); }
    nav(`/room/${room.code}`);
  }

  const camLabel = { idle: 'Not needed for this mode', ready: 'Ready', denied: 'Permission blocked', unsupported: 'Not supported' }[cam.status];
  return (
    <div className="stack">
      <h1>Join a meeting</h1>
      <div className="grid g2">
        <form className="card stack" onSubmit={join} noValidate>
          <Field label="Room code or link" error={error}>{(p) => <input {...p} type="text" placeholder="SKT-4821" autoCapitalize="characters" value={f.code} onChange={(e) => set('code', e.target.value.replace(/.*code=/, ''))} />}</Field>
          <Field label="Your display name">{(p) => <input {...p} type="text" value={f.name} onChange={(e) => set('name', e.target.value)} />}</Field>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label">How will you take part?</legend>
            <div className="choice">{MODES.map(([k, i, l]) => <label key={k}><input type="radio" name="mode" checked={f.mode === k} onChange={() => set('mode', k)} /><Icon name={i} /> {l}</label>)}</div>
          </fieldset>
          <button className="btn primary block" disabled={state !== 'idle'}>{state === 'checking' ? 'Checking room…' : state === 'waiting' ? 'Waiting for the host to admit you…' : 'Join meeting'}</button>
          <p className="small muted" style={{ textAlign: 'center' }}>Private meeting? The host will admit you after you join.</p>
          {!user && <p className="small muted" style={{ textAlign: 'center' }}>Joining as a guest. Guests can take part but cannot publish or export.</p>}
        </form>
        <section className="card stack"><h2>Check your setup</h2>
          <div className="cam">{f.mode !== 'type' && cam.status === 'ready' ? <video ref={cam.ref} autoPlay muted playsInline aria-label="Camera preview" /> : <span>{f.mode === 'type' ? 'Camera is not needed for typing' : camLabel}</span>}</div>
          <table className="t"><tbody>
            <tr><td><Icon name="video" /> Camera</td><td><strong>{camLabel}</strong></td></tr>
            <tr><td><Icon name="hand" /> Hand tracking</td><td className="muted">Starts when you join</td></tr>
            <tr><td><Icon name="mic" /> Microphone</td><td><strong>{mic}</strong> {mic !== 'Ready' && <button type="button" className="btn sm" onClick={checkMic}>Check</button>}</td></tr>
          </tbody></table>
        </section>
      </div>
    </div>
  );
}
