import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Transcript from '../components/Transcript.jsx';
import Icon from '../components/Icon.jsx';
import { Badge, Empty, Modal, Skeleton, download, fmtDate, fmtMin, transcriptText } from '../components/ui.jsx';
import { generateSummary, getMeeting, publishMeeting } from '../services/api.js';

const TYPES = [['short', 'Short'], ['detailed', 'Detailed'], ['keypoints', 'Key points'], ['decisions', 'Decisions'], ['actions', 'Action items']];

export default function MeetingDetails() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [m, setM] = useState(undefined);
  const [active, setActive] = useState(params.get('msg'));
  const [type, setType] = useState('short');
  const [state, setState] = useState('idle'); // idle | loading | error
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getMeeting(id).then(setM); }, [id]);

  if (m === undefined) return <Skeleton lines={6} />;
  if (!m) return <div className="center"><h1>Meeting not found</h1><Link className="btn" to="/history">Back to history</Link></div>;
  const selected = m.transcript.find((t) => t.id === active);
  const canPublish = m.visibility === 'public' && !m.published && m.status !== 'live';

  async function generate() {
    setState('loading');
    setError('');
    try { const text = await generateSummary(m.id, type); setM({ ...m, summary: { ...m.summary, [type]: text } }); setState('idle'); } catch (e) { setError(e.message); setState('error'); }
  }
  async function publish() {
    setBusy(true);
    try { setM(await publishMeeting(m.id)); setConfirm(false); } catch (e) { setError(e.message); }
    setBusy(false);
  }

  return (
    <div className="stack">
      <p className="small"><Link to="/history">History</Link> / {m.title}</p>
      <div className="row spread">
        <div><h1>{m.title} {m.published ? <Badge tone="blue"><Icon name="globe" size={12} /> Published</Badge> : <Badge><Icon name="lock" size={12} /> {m.visibility === 'public' ? 'Public (unpublished)' : 'Private'}</Badge>}</h1>
          <p className="muted">{fmtDate(m.date)} · {fmtMin(m.minutes)} · {m.participants} participants · Host: {m.host}</p></div>
        <div className="row">
          <Link className="btn" to={`/assistant?meeting=${m.id}`}><Icon name="ai" /> Ask AI</Link>
          <button className="btn" onClick={() => download(`${m.title}.txt`, transcriptText(m))}><Icon name="download" /> Export</button>
          <button className="btn primary" disabled={!canPublish} title={canPublish ? '' : m.published ? 'Already published' : 'Only ended public meetings can be published'} onClick={() => setConfirm(true)}><Icon name="globe" /> Publish</button>
        </div>
      </div>
      {error && state !== 'error' && <div className="notice bad" role="alert">{error}</div>}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
        <section className="card"><h2>Transcript <span className="muted small" style={{ fontWeight: 400 }}>· chronological · {m.transcript.length} sentences</span></h2>
          {selected && <p className="notice small">Selected: <strong>{selected.speaker}</strong> at {selected.time}</p>}
          {m.recording ? <Transcript messages={m.transcript} activeId={active} onSelect={(t) => setActive(t.id)} /> : <Empty title="Transcript recording was off">No transcript was stored for this meeting.</Empty>}
        </section>
        <section className="card stack"><h2>AI summary</h2>
          <p className="small muted">Created only when you request it. Nothing is generated automatically.</p>
          <div className="chips" role="tablist" aria-label="Summary type">{TYPES.map(([k, l]) => <button key={k} role="tab" aria-selected={type === k} className="chip" onClick={() => { setType(k); setState('idle'); }}>{l}</button>)}</div>
          {state === 'loading' ? <div className="empty"><Skeleton lines={3} /><span className="small">Generating summary…</span></div>
            : m.summary[type] ? <div><p style={{ whiteSpace: 'pre-line' }}>{m.summary[type]}</p><p className="small muted">Demo summary generated on request.</p></div>
            : <Empty title={`No ${TYPES.find((t) => t[0] === type)[1].toLowerCase()} summary yet`}>Select a type, then generate when ready.</Empty>}
          {state === 'error' && <div className="notice bad" role="alert">{error}</div>}
          <button className="btn primary" disabled={state === 'loading' || !m.recording} onClick={generate}><Icon name="ai" /> {m.summary[type] ? 'Regenerate summary' : 'Generate Summary'}</button>
          {!m.recording && <p className="small muted">Summaries need a stored transcript.</p>}
        </section>
      </div>
      {confirm && <Modal title="Publish this meeting?" onClose={() => setConfirm(false)} actions={<><button className="btn" onClick={() => setConfirm(false)}>Cancel</button><button className="btn primary" disabled={busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish'}</button></>}>
        <p>Anyone, including guests who are not signed in, will be able to read the transcript and ask the AI about it.</p>
        <p className="notice warn small">Only sentences from people who consented to publishing should be included. Check the transcript first.</p>
      </Modal>}
    </div>
  );
}
