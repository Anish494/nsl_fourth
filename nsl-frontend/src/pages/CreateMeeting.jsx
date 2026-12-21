import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Field, Toggle } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { MeetingReadyCard } from '../components/lifecycle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { createMeeting } from '../services/api.js';

export default function CreateMeeting() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { toast } = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ title: '', description: '', visibility: 'private', countdown: settings.countdown ?? 5, tts: settings.tts, recording: true, waitingRoom: true, invites: '' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    const er = {};
    if (!f.title.trim()) er.title = 'Give the meeting a title.';
    const emails = f.invites.split(/[,\s]+/).filter(Boolean);
    if (emails.some((m) => !/^\S+@\S+\.\S+$/.test(m))) er.invites = 'Check the email addresses. Separate them with commas.';
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      setCreated(await createMeeting({ ...f, countdown: Number(f.countdown), invites: emails }, user.name));
    } catch (err) {
      toast({ tone: 'error', message: err.status === 0 ? "Couldn't create the meeting. Check your connection." : err.message, action: { label: 'Retry', onClick: () => submit(e) } });
    }
    setBusy(false);
  }

  const enter = () => { sessionStorage.setItem('skt.join', JSON.stringify({ name: user.name, mode: 'sign', host: true })); nav(`/room/${created.code}`); };

  return (
    <div className="stack">
      <h1>Create meeting</h1>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)', alignItems: 'start' }}>
        <form className="card stack" onSubmit={submit} noValidate>
          <Field label="Meeting title" error={errs.title}>{(p) => <input {...p} type="text" value={f.title} disabled={!!created} onChange={(e) => set('title', e.target.value)} />}</Field>
          <Field label="Description (optional)">{(p) => <textarea {...p} value={f.description} disabled={!!created} onChange={(e) => set('description', e.target.value)} />}</Field>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }} disabled={!!created}>
            <legend className="label">Visibility</legend>
            <div className="choice">
              <label><input type="radio" name="vis" checked={f.visibility === 'private'} onChange={() => set('visibility', 'private')} /><Icon name="lock" /> Private<small>Only invited people can join and read the transcript.</small></label>
              <label><input type="radio" name="vis" checked={f.visibility === 'public'} onChange={() => set('visibility', 'public')} /><Icon name="globe" /> Public<small>Not readable by everyone while live. You can publish the transcript afterwards.</small></label>
            </div>
          </fieldset>
          <Field label="Sentence auto-accept countdown" hint="Signers can set their own countdown in Settings, which takes priority for their sentences.">{(p) => (
            <select {...p} value={f.countdown} disabled={!!created} onChange={(e) => set('countdown', e.target.value)}>{[3, 5, 8, 10].map((s) => <option key={s} value={s}>{s} seconds</option>)}<option value={0}>Manual accept only</option></select>)}</Field>
          <Toggle label="Waiting room for new participants" hint="You admit people before they enter." checked={f.waitingRoom} disabled={!!created} onChange={(v) => set('waitingRoom', v)} />
          <Toggle label="Enable text-to-speech for accepted sentences" checked={f.tts} disabled={!!created} onChange={(v) => set('tts', v)} />
          <div>
            <Toggle label="Record transcript" checked={f.recording} disabled={!!created} onChange={(v) => set('recording', v)} />
            <p className={`notice ${f.recording ? 'ok' : 'warn'} small`} style={{ marginTop: '.4rem' }}>
              {f.recording ? 'The transcript is stored, so summaries, the AI assistant and publishing are available.' : 'No transcript will be stored. There will be no summary, no AI assistant, and nothing to publish for this meeting.'}
            </p>
          </div>
          <Field label="Invite by email" error={errs.invites}>{(p) => <input {...p} type="text" placeholder="name@example.com, …" value={f.invites} disabled={!!created} onChange={(e) => set('invites', e.target.value)} />}</Field>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => nav('/dashboard')}>Cancel</button>
            <button className="btn primary" disabled={busy || !!created}><Icon name="video" /> {busy ? 'Creating…' : 'Create & start'}</button>
          </div>
        </form>
        <div className="stack">
          {created ? <MeetingReadyCard code={created.code} onEnter={enter} /> : (
            <section className="card"><h2>Room code</h2><p className="muted">Your room code appears here after the meeting is created.</p></section>
          )}
          <section className="notice ok"><strong><Icon name="shield" /> How review works</strong><p style={{ margin: '.3rem 0 0' }}>Each signer reviews generated sentences privately. They enter the shared transcript when accepted, or when the countdown ends.</p></section>
        </div>
      </div>
    </div>
  );
}
