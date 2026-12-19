import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import { Field, Skeleton, Toggle, copyText, initials } from '../components/ui.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { deleteMeeting, getMeeting, updateMeeting } from '../services/api.js';
import { NotFoundView } from './ServerError.jsx';

const SECTIONS = [['details', 'Details'], ['visibility', 'Visibility'], ['preferences', 'Preferences'], ['participants', 'Participants'], ['danger', 'Danger zone']];
const FIELDS = ['title', 'description', 'datetime', 'visibility', 'waitingRoom', 'tts', 'recording', 'countdown'];
const pick = (m) => Object.fromEntries(FIELDS.map((k) => [k, m[k] ?? '']));

export default function MeetingSettings() {
  const { id } = useParams();
  const nav = useNavigate();
  const { toast } = useToast();
  const [meeting, setMeeting] = useState(undefined);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [del, setDel] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [active, setActive] = useState('details');
  const refs = useRef({});

  useEffect(() => { getMeeting(id).then((m) => { setMeeting(m); if (m) setForm(pick(m)); }); }, [id]);

  const saved = useMemo(() => (meeting ? pick(meeting) : null), [meeting]);
  const dirty = !!form && !!saved && FIELDS.some((k) => form[k] !== saved[k]);

  // Warn before closing the tab with unsaved changes
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // Highlight the section in view
  useEffect(() => {
    if (!form) return undefined;
    const io = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setActive(top.target.id.replace('sec-', ''));
    }, { rootMargin: '-20% 0px -60% 0px' });
    Object.values(refs.current).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [form]);

  if (meeting === undefined) return <Skeleton lines={6} label="Loading meeting settings" />;
  if (!meeting) return <NotFoundView signedIn />;
  if (meeting.myRole !== 'host') {
    return <div className="stack" style={{ maxWidth: 640 }}><h1>Meeting settings</h1><div className="notice warn">Only the host can change the settings of <strong>{meeting.title}</strong>.</div><Link className="btn" to={`/history/${id}`}>Back to the meeting</Link></div>;
  }

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };

  async function save(values = form, { undoOf } = {}) {
    const er = {};
    if (!values.title.trim()) er.title = 'Give the meeting a title.';
    if (values.title.length > 200) er.title = 'Keep the title under 200 characters.';
    setErrors(er);
    if (Object.keys(er).length) { refs.current.details?.scrollIntoView({ behavior: 'smooth' }); return; }
    setSaving(true);
    const before = saved;
    try {
      const m = await updateMeeting(id, { ...values, countdown: Number(values.countdown) });
      setMeeting(m);
      setForm(pick(m));
      if (undoOf) toast({ message: 'Changes undone.' });
      else toast({ message: 'Settings saved', action: { label: 'Undo', onClick: () => save(before, { undoOf: true }) } });
    } catch (e) {
      toast({ tone: 'error', message: e.status === 0 ? "Couldn't save. Check your connection." : e.message, action: { label: 'Retry', onClick: () => save(values, { undoOf }) } });
    }
    setSaving(false);
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteMeeting(id);
      toast({ message: `“${meeting.title}” was deleted.` });
      nav('/history', { replace: true });
    } catch (e) {
      setDeleting(false);
      setDel(false);
      toast({ tone: 'error', message: e.message });
    }
  }

  const sec = (key) => ({ id: `sec-${key}`, ref: (el) => { refs.current[key] = el; } });
  const link = `${location.origin}/join?code=${meeting.code}`;

  return (
    <div className="stack" style={{ maxWidth: 1040 }}>
      <div className="row spread sticky-save">
        <div className="row"><Link to={`/history/${id}`} className="row small" style={{ gap: '.2rem' }}><Icon name="arrowLeft" size={16} /> Meeting</Link><h1 style={{ margin: 0 }}>Meeting settings</h1></div>
        <div className="row">
          {dirty && <span className="small muted" role="status">Unsaved changes</span>}
          {dirty && <button className="btn" onClick={() => { setForm(saved); setErrors({}); }}>Discard</button>}
          <button className="btn primary" disabled={!dirty || saving} onClick={() => save()}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="section-nav" aria-label="Settings sections">
          {SECTIONS.map(([k, l]) => <a key={k} href={`#sec-${k}`} className={k === 'danger' ? 'danger' : ''} aria-current={active === k} onClick={(e) => { e.preventDefault(); refs.current[k]?.scrollIntoView({ behavior: 'smooth' }); setActive(k); }}>{l}</a>)}
        </nav>

        <div className="stack">
          <section className="card stack" {...sec('details')} aria-labelledby="h-details">
            <h2 id="h-details">Meeting details</h2>
            <Field label="Title" error={errors.title}>{(p) => <input {...p} type="text" maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} />}</Field>
            <Field label="Description">{(p) => <textarea {...p} value={form.description} onChange={(e) => set('description', e.target.value)} />}</Field>
            <div className="grid g2">
              <Field label="Date & time">{(p) => <input {...p} type="datetime-local" value={form.datetime} onChange={(e) => set('datetime', e.target.value)} />}</Field>
              <Field label="Room code" hint="Generated when the meeting was created. It can't be changed.">{(p) => (
                <div className="readonly-copy">
                  <input {...p} type="text" readOnly value={meeting.code} />
                  <button type="button" className="icon-btn" style={{ width: 42, height: 42 }} aria-label="Copy invite link" onClick={async () => toast(await copyText(link) ? { message: 'Invite link copied.' } : { tone: 'error', message: "Couldn't copy. Select the code instead." })}><Icon name="copy" /></button>
                </div>)}</Field>
            </div>
          </section>

          <section className="card stack" {...sec('visibility')} aria-labelledby="h-vis">
            <h2 id="h-vis">Visibility</h2>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="sr-only">Who can join and read the transcript</legend>
              <div className="choice">
                <label><input type="radio" name="vis" checked={form.visibility === 'private'} disabled={meeting.published} onChange={() => set('visibility', 'private')} /><Icon name="lock" /> Private<small>Invited participants only.</small></label>
                <label><input type="radio" name="vis" checked={form.visibility === 'public'} onChange={() => set('visibility', 'public')} /><Icon name="globe" /> Public<small>The host can publish the transcript after the meeting.</small></label>
              </div>
            </fieldset>
            {meeting.published
              ? <p className="notice small">This meeting is published. To make it private, unpublish it from the <Link to={`/history/${id}`}>meeting page</Link> first.</p>
              : <p className="notice warn small"><Icon name="alert" size={14} /> Choosing Public doesn't publish anything. The transcript only becomes public when the host publishes it after the meeting, which shows speaker names and the full transcript. Participants are notified.</p>}
          </section>

          <section className="card stack" {...sec('preferences')} aria-labelledby="h-pref">
            <h2 id="h-pref">Preferences</h2>
            <Toggle label="Waiting room for new participants" hint="The host admits people before they enter." checked={!!form.waitingRoom} onChange={(v) => set('waitingRoom', v)} />
            <Toggle label="Text-to-speech on by default" checked={!!form.tts} onChange={(v) => set('tts', v)} />
            <div>
              <Toggle label="Record transcript" checked={!!form.recording} onChange={(v) => set('recording', v)} />
              {!form.recording && <p className="notice warn small" style={{ marginTop: '.4rem' }}>No transcript will be stored from now on. There will be no summary, no AI assistant, and nothing to publish for new messages.</p>}
            </div>
            <div className="toggle">
              <label htmlFor="cd" style={{ margin: 0 }}>Sentence auto-accept countdown<span className="hint" style={{ display: 'block', fontWeight: 400 }}>The default. A signer's own setting takes priority for their sentences.</span></label>
              <select id="cd" style={{ width: 'auto' }} value={form.countdown} onChange={(e) => set('countdown', Number(e.target.value))}>
                {[3, 5, 8, 10].map((s) => <option key={s} value={s}>{s} s</option>)}<option value={0}>Manual</option>
              </select>
            </div>
          </section>

          <section className="card" {...sec('participants')} aria-labelledby="h-people">
            <div className="row spread"><h2 id="h-people" style={{ margin: 0 }}>Participants ({meeting.people.length})</h2><Link to={`/meetings/${id}/participants`}>Manage participants</Link></div>
            <div className="avatars" style={{ marginTop: '.7rem' }} aria-label={meeting.people.map((p) => p.name).join(', ')}>
              {meeting.people.slice(0, 8).map((p) => <span key={p.id} className="avatar" title={p.name} aria-hidden="true">{initials(p.name)}</span>)}
              {meeting.people.length > 8 && <span className="avatar" aria-hidden="true">+{meeting.people.length - 8}</span>}
            </div>
            {meeting.waiting.length > 0 && <p className="small" style={{ marginTop: '.6rem' }}><Icon name="hourglass" size={14} /> {meeting.waiting.length} waiting to join</p>}
          </section>

          <section className="card danger-zone row spread" {...sec('danger')} aria-labelledby="h-danger">
            <div><h2 id="h-danger" className="danger-text" style={{ marginBottom: '.2rem' }}>Danger zone</h2><p className="muted" style={{ margin: 0 }}>Deleting removes the transcript and summaries permanently.</p></div>
            <button className="btn outline-danger" onClick={() => setDel(true)}><Icon name="trash" /> Delete meeting</button>
          </section>
        </div>
      </div>

      {del && (
        <ConfirmDialog title={`Delete “${meeting.title}”?`} danger confirmLabel="Delete" confirmWord="DELETE" busy={deleting} onCancel={() => setDel(false)} onConfirm={remove}>
          <p>The transcript and summaries will be permanently removed. {meeting.published && 'The public page will stop working.'} This can't be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
