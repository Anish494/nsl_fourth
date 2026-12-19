import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Field } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { WaitingRoomCard } from '../components/lifecycle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useCamera } from '../hooks/useCamera.js';
import { CONFIG } from '../config.js';
import { CODE_PATTERN, cancelJoin, pollJoin, requestJoin } from '../services/api.js';

const MODES = [['sign', 'hand', 'Sign'], ['speak', 'mic', 'Speak'], ['type', 'keyboard', 'Type']];

export default function JoinMeeting() {
  const { user } = useAuth();
  const { toast } = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [f, setF] = useState({ code: params.get('code') || '', name: user?.name || '', mode: 'sign', signMeeting: params.get('sm') || '', signPin: '' });
  const [error, setError] = useState('');
  const [state, setState] = useState('idle'); // idle | checking | waiting | cancelling
  const [waiting, setWaiting] = useState(null); // { requestId, room }
  const [mic, setMic] = useState('Permission needed');
  const cam = useCamera(f.mode === 'sign' || f.mode === 'speak');
  const poll = useRef(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  // While waiting for the host, ask the server every 2 seconds
  useEffect(() => {
    if (!waiting) return undefined;
    poll.current = setInterval(async () => {
      try {
        const { status } = await pollJoin(waiting.requestId);
        if (status === 'admitted') { clearInterval(poll.current); toast({ message: 'The host let you in.' }); nav(`/room/${waiting.room.code}`); }
        if (status === 'denied' || status === 'cancelled') { clearInterval(poll.current); setWaiting(null); setState('idle'); setError(status === 'denied' ? "The host didn't admit you to this meeting." : ''); }
      } catch { /* keep waiting; the next poll will try again */ }
    }, 2000);
    return () => clearInterval(poll.current);
  }, [waiting, nav, toast]);

  async function checkMic() {
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); setMic('Ready'); } catch { setMic('Blocked or unavailable'); }
  }

  async function join(e) {
    e.preventDefault();
    setError('');
    const code = f.code.trim().toUpperCase();
    if (!CODE_PATTERN.test(code)) return setError("We couldn't find that room. Codes look like SKT-4821.");
    if (!f.name.trim()) return setError('Enter a display name.');
    setState('checking');
    try {
      const res = await requestJoin(code, f.name.trim(), { signedIn: !!user, mode: f.mode });
      sessionStorage.setItem('skt.join', JSON.stringify({ name: f.name.trim(), mode: f.mode, signMeeting: f.signMeeting.trim(), signPin: f.signPin }));
      if (res.status === 'admitted') return nav(`/room/${res.room.code}`);
      setWaiting({ requestId: res.requestId, room: res.room });
      setState('waiting');
    } catch (err) {
      setState('idle');
      setError(err.message);
    }
    return undefined;
  }

  async function cancel() {
    setState('cancelling');
    clearInterval(poll.current);
    await cancelJoin(waiting.requestId);
    setWaiting(null);
    setState('idle');
  }

  const camLabel = { idle: 'Not needed for this mode', checking: 'Checking…', prompt: 'Permission needed', ready: 'Ready', denied: 'Permission blocked', unsupported: 'Not available' }[cam.status];
  return (
    <div className="stack">
      <h1>Join a meeting</h1>
      <div className="grid g2">
        {waiting ? <WaitingRoomCard room={waiting.room} onCancel={cancel} cancelling={state === 'cancelling'} /> : (
          <form className="card stack" onSubmit={join} noValidate>
            <Field label="Room code or link" error={error}>{(p) => <input {...p} type="text" placeholder="SKT-4821" autoCapitalize="characters" value={f.code} onChange={(e) => { set('code', e.target.value.replace(/.*code=/, '')); setError(''); }} />}</Field>
            <Field label="Your display name">{(p) => <input {...p} type="text" value={f.name} onChange={(e) => set('name', e.target.value)} />}</Field>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label">How will you take part?</legend>
              <div className="choice">{MODES.map(([k, i, l]) => <label key={k}><input type="radio" name="mode" checked={f.mode === k} onChange={() => set('mode', k)} /><Icon name={i} /> {l}</label>)}</div>
            </fieldset>
            {CONFIG.signWsUrl && f.mode === 'sign' && (
              <fieldset className="stack" style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '.8rem', margin: 0 }}>
                <legend className="label" style={{ padding: '0 .3rem' }}>Sign recognition service</legend>
                <p className="hint" style={{ margin: 0 }}>Until meetings are connected to the backend, enter the meeting number and PIN from the recognition service. Your host has them.</p>
                <div className="grid g2">
                  <Field label="Meeting number">{(p) => <input {...p} type="text" inputMode="numeric" value={f.signMeeting} onChange={(e) => set('signMeeting', e.target.value)} />}</Field>
                  <Field label="PIN">{(p) => <input {...p} type="password" autoComplete="off" value={f.signPin} onChange={(e) => set('signPin', e.target.value)} />}</Field>
                </div>
              </fieldset>
            )}
            <button className="btn primary block" disabled={state !== 'idle'}>{state === 'checking' ? 'Checking room…' : 'Join meeting'}</button>
            <p className="small muted" style={{ textAlign: 'center' }}>Private meeting with a waiting room? The host admits you after you ask to join.</p>
            {!user && <p className="small muted" style={{ textAlign: 'center' }}>Joining as a guest. Guests can take part but cannot publish or export.</p>}
          </form>
        )}
        <section className="card stack"><h2>Check your setup</h2>
          <div className="cam-state">
            {f.mode !== 'type' && cam.status === 'ready' ? <video ref={cam.ref} autoPlay muted playsInline aria-label="Camera preview, visible only to you" /> : (
              <span>{f.mode === 'type' ? 'Camera is not needed for typing' : cam.status === 'prompt' || cam.status === 'denied' ? <button type="button" className="btn primary" onClick={cam.request}>{cam.status === 'denied' ? 'Try camera again' : 'Allow camera'}</button> : camLabel}</span>
            )}
            {waiting && cam.status === 'ready' && <span className="tag">Only you can see this</span>}
          </div>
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
