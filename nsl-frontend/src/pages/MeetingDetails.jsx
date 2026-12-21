import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import SummaryPanel from '../components/SummaryPanel.jsx';
import TranscriptTools from '../components/TranscriptTools.jsx';
import { PublishedBanner } from '../components/lifecycle.jsx';
import { Badge, Empty, Skeleton, download, fmtDate, fmtMin, transcriptText } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { deleteMessage, editMessage, getMeeting, publishMeeting, unpublishMeeting } from '../services/api.js';
import { NotFoundView } from './ServerError.jsx';

export default function MeetingDetails() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const [m, setM] = useState(undefined);
  const [active, setActive] = useState(params.get('msg'));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [justPublished, setJustPublished] = useState(false);
  useEffect(() => { getMeeting(id).then(setM); }, [id]);

  if (m === undefined) return <Skeleton lines={6} label="Loading meeting" />;
  if (!m || !m.myRole) return <NotFoundView signedIn />;

  const isHost = m.myRole === 'host';
  const canModerate = isHost || m.myRole === 'moderator';
  const lines = m.transcript.filter((t) => !t.removed);
  const publishBlocker = m.published ? 'Already published'
    : m.visibility !== 'public' ? 'Only public meetings can be published. Change visibility in settings first.'
      : m.status === 'live' ? 'End the meeting before publishing it.'
        : !lines.length ? 'There is no transcript to publish.' : !isHost ? 'Only the host can publish.' : '';

  // Applies a changed message to local state; returns false on error so the editor stays open
  const apply = (fn) => async (...args) => {
    try {
      const msg = await fn(...args);
      setM((cur) => ({ ...cur, transcriptVersion: (cur.transcriptVersion || 0) + 1, transcript: cur.transcript.map((t) => (t.id === msg.id ? msg : t)) }));
      return true;
    } catch (e) { toast({ tone: 'error', message: e.message }); return false; }
  };

  async function publish() {
    setBusy(true);
    try { setM(await publishMeeting(m.id)); setConfirm(false); setJustPublished(true); } catch (e) { toast({ tone: 'error', message: e.message }); }
    setBusy(false);
  }
  async function unpublish() {
    setBusy(true);
    try { setM(await unpublishMeeting(m.id)); setJustPublished(false); toast({ message: 'Unpublished. The public page and public AI no longer work.' }); return true; } catch (e) { toast({ tone: 'error', message: e.message }); return false; } finally { setBusy(false); }
  }

  return (
    <div className="stack">
      <p className="small"><Link to="/history">History</Link> / {m.title}</p>
      <div className="row spread">
        <div><h1>{m.title} {m.published ? <Badge tone="blue"><Icon name="globe" size={12} /> Published</Badge> : <Badge><Icon name="lock" size={12} /> {m.visibility === 'public' ? 'Public (unpublished)' : 'Private'}</Badge>}{m.status === 'live' && <> <Badge tone="red">Live</Badge></>}</h1>
          <p className="muted">{fmtDate(m.date)} · {fmtMin(m.minutes)} · {m.people.length} participants · Host: {m.host}</p></div>
        <div className="row">
          {isHost && <Link className="btn" to={`/meetings/${m.id}/settings`}><Icon name="cog" /> Settings</Link>}
          <Link className="btn" to={`/assistant?meeting=${m.id}`}><Icon name="ai" /> Ask AI</Link>
          <button className="btn" onClick={() => download(`${m.title}.txt`, transcriptText(m))}><Icon name="download" /> Export</button>
          {m.published && isHost
            ? <button className="btn" onClick={() => setJustPublished(true)}><Icon name="globe" /> Public page</button>
            : <button className="btn primary" disabled={!!publishBlocker} title={publishBlocker} aria-describedby={publishBlocker ? 'pub-why' : undefined} onClick={() => setConfirm(true)}><Icon name="globe" /> Publish</button>}
        </div>
      </div>
      {publishBlocker && !m.published && isHost && <p id="pub-why" className="small muted" style={{ marginTop: '-.6rem' }}>{publishBlocker}</p>}

      {m.published && justPublished && <PublishedBanner meeting={m} onUnpublish={unpublish} busy={busy} />}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', alignItems: 'start' }}>
        <section className="card"><h2>Transcript <span className="muted small" style={{ fontWeight: 400 }}>· chronological · {lines.length} sentences</span></h2>
          {m.recording ? (
            <TranscriptTools messages={m.transcript} people={m.people.map((p) => p.name)} activeId={active} onSelect={(t) => setActive(t.id)}
              canEdit={(t) => canModerate || t.speaker === user?.name} canReattribute={canModerate} canSeeHistory={canModerate}
              onEdit={apply((mid, text) => editMessage(m.id, mid, { text }, user.name))}
              onChangeSpeaker={apply((mid, speaker) => editMessage(m.id, mid, { speaker }, user.name))}
              onDelete={apply((mid) => deleteMessage(m.id, mid, user.name))}
              emptyText="No accepted messages were recorded in this meeting." />
          ) : <Empty icon="doc" title="Transcript recording was off">No transcript was stored for this meeting.</Empty>}
        </section>
        <section className="card stack"><h2>AI summary</h2>
          <p className="small muted" style={{ margin: 0 }}>Created only when you request it. Nothing is generated automatically.</p>
          <SummaryPanel meeting={m} user={user} initialType={params.get('tab') === 'summary' ? Object.keys(m.summary)[0] || 'short' : 'short'}
            onChange={(summary) => setM((cur) => ({ ...cur, summary }))} onSource={(sid) => setActive(sid)} />
        </section>
      </div>

      {confirm && (
        <ConfirmDialog title="Publish this meeting?" confirmLabel="Publish" busy={busy} onCancel={() => setConfirm(false)} onConfirm={publish}>
          <p>Anyone, including guests who are not signed in, will be able to read the transcript with speaker names and ask the AI about it. Participants are notified.</p>
          <p className="notice warn small">Only sentences from people who consented to publishing should be included. Check the transcript first: removed messages stay as placeholders.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
