import { useState } from 'react';
import { Link } from 'react-router-dom';
import ConfirmDialog from './ConfirmDialog.jsx';
import Icon, { Spinner } from './Icon.jsx';
import { copyText } from './ui.jsx';
import { useToast } from '../context/ToastContext.jsx';

// Meeting lifecycle states (page 26)

export function MeetingReadyCard({ code, onEnter }) {
  const { toast } = useToast();
  const link = `${location.origin}/join?code=${code}`;
  return (
    <section className="card state-card" aria-live="polite">
      <span className="state-ico ok" aria-hidden="true"><Icon name="check" size={26} /></span>
      <h2 style={{ margin: 0 }}>Meeting is ready</h2>
      <p className="room-code">{code}</p>
      <p className="small muted" style={{ margin: 0 }}>Share the code or the link to invite people.</p>
      <button className="btn block" onClick={async () => toast(await copyText(link) ? { message: 'Invite link copied.' } : { tone: 'error', message: "Couldn't copy the link." })}><Icon name="copy" /> Copy invite link</button>
      <button className="btn primary block" onClick={onEnter}>Enter room</button>
    </section>
  );
}

export function WaitingRoomCard({ room, onCancel, cancelling }) {
  return (
    <section className="card state-card" aria-live="polite">
      <span className="state-ico wait" aria-hidden="true"><Icon name="hourglass" size={30} /></span>
      <h2 style={{ margin: 0 }}>Waiting for the host to let you in</h2>
      <p style={{ margin: 0 }}>{room.title} · {room.host}</p>
      <p className="small muted" style={{ margin: 0 }}>Your camera preview stays private. Nobody sees it until you're admitted.</p>
      <p className="small row" style={{ gap: '.35rem', margin: 0 }}><Spinner size={14} /> Waiting…</p>
      <button className="btn" onClick={onCancel} disabled={cancelling}>{cancelling ? 'Cancelling…' : 'Cancel request'}</button>
    </section>
  );
}

export function ConnectionBanner({ conn }) {
  if (conn.status === 'reconnecting') return <div className="banner reconnecting" role="status"><Spinner size={16} /> Reconnecting… attempt {conn.attempt} of {conn.max}</div>;
  if (conn.status === 'restored') return <div className="banner restored" role="status"><Icon name="checkCircle" size={16} /> Back online. Transcript synced.</div>;
  return null;
}

export function OfflineCard({ conn, pending }) {
  if (conn.status !== 'offline') return null;
  return (
    <section className="card state-card" style={{ background: 'var(--bad-bg)', borderColor: '#fecdca' }} role="alert">
      <span className="state-ico bad" aria-hidden="true"><Icon name="wifiOff" size={30} /></span>
      <h2 className="danger-text" style={{ margin: 0 }}>You're offline</h2>
      <p style={{ margin: 0 }}>
        {pending ? `Your ${pending === 1 ? 'pending sentence is' : `${pending} pending sentences are`} kept on this device. When you reconnect, ${pending === 1 ? 'it comes' : 'they come'} back for review. Nothing is sent automatically.` : 'Messages can be sent again once you reconnect.'}
      </p>
      <button className="btn primary" onClick={conn.reconnect}>Reconnect now</button>
    </section>
  );
}

export function LeaveDialog({ code, pending, onStay, onLeave }) {
  return (
    <ConfirmDialog title="Leave this meeting?" danger confirmLabel="Leave" cancelLabel="Stay" onCancel={onStay} onConfirm={onLeave}>
      <p>It keeps going for others. You can rejoin with <strong>{code}</strong>.{pending > 0 && ` Your ${pending} pending sentence${pending > 1 ? 's' : ''} will be discarded; accepted messages stay in the transcript.`}</p>
    </ConfirmDialog>
  );
}

// Ending never publishes. Publishing is a separate, confirmed step on the meeting page afterwards.
export function EndMeetingDialog({ count, busy, onCancel, onEnd }) {
  return (
    <ConfirmDialog title={`End meeting for all ${count} participants?`} danger confirmLabel="End meeting" busy={busy} onCancel={onCancel} onConfirm={onEnd}>
      <p>Recognition and voice stop for everyone, and the transcript is saved to history. This can't be undone.</p>
      <p className="notice small row" style={{ gap: '.4rem' }}><Icon name="lock" size={14} /> The meeting stays private after it ends. Nothing becomes public unless the host publishes it later.</p>
    </ConfirmDialog>
  );
}

export function PublishedBanner({ meeting, onUnpublish, busy }) {
  const { toast } = useToast();
  const [ask, setAsk] = useState(false);
  const link = `${location.origin}/public/${meeting.id}`;
  return (
    <section className="card state-card" aria-live="polite">
      <span className="state-ico globe" aria-hidden="true"><Icon name="globe" size={26} /></span>
      <h2 style={{ margin: 0 }}>{meeting.title} is now public</h2>
      <p className="muted" style={{ margin: 0 }}>Anyone can read the transcript and ask the AI about it. You can unpublish at any time.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link className="btn primary" to={`/public/${meeting.id}`}>View public page</Link>
        <button className="btn" onClick={async () => toast(await copyText(link) ? { message: 'Public link copied.' } : { tone: 'error', message: "Couldn't copy the link." })}><Icon name="copy" /> Copy link</button>
        <button className="btn" onClick={() => setAsk(true)}>Unpublish</button>
      </div>
      {ask && (
        <ConfirmDialog title="Unpublish this meeting?" confirmLabel="Unpublish" busy={busy} onCancel={() => setAsk(false)} onConfirm={async () => { if (await onUnpublish()) setAsk(false); }}>
          <p>It will be removed from the public meetings directory, and the public link and public AI will stop working. Participants keep access, and it stays in your history.</p>
          <p className="small muted">Copies that people already saved or shared can't be recalled.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
