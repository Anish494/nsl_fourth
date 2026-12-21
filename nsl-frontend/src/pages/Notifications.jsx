import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Empty, SkeletonRows, timeAgo } from '../components/ui.jsx';
import { useNotifications } from '../context/NotificationsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const TABS = [['all', 'All'], ['invitations', 'Invitations'], ['activity', 'Activity'], ['updates', 'Updates']];
const ICON = { invite: 'mail', join: 'userPlus', hand: 'hand', reschedule: 'calendar', published: 'globe', summary: 'ai' };
const isToday = (d) => new Date(d).toDateString() === new Date().toDateString();

// Where a notification leads: the live room (join requests while live), the join page (live invitations),
// the public page, the summary, or the meeting's transcript
function destination(n) {
  const live = n.meetingStatus === 'live';
  if (n.kind === 'join' && live) return `/room/${n.code}`;
  if (n.kind === 'invite' && live) return `/join?code=${n.code}`;
  if (n.kind === 'published') return `/public/${n.meetingId}`;
  return `/history/${n.meetingId}${n.kind === 'summary' ? '?tab=summary' : ''}`;
}

function Sentence({ n }) {
  if (n.targetFirst) return <><strong>{n.target}</strong> {n.verb}</>;
  if (n.after) return <>{n.verb} <strong>{n.target}</strong> {n.after}</>;
  return <>{n.actor && <><strong>{n.actor}</strong> </>}{n.verb} <strong>{n.target}</strong></>;
}

function Item({ n, onOpen, onRespond, busy }) {
  return (
    <li className={`notif ${n.read ? '' : 'unread'}`}>
      <span className={`notif-ico ${n.kind}`} aria-hidden="true"><Icon name={ICON[n.kind]} /></span>
      <div className="notif-main">
        <button className="notif-link" onClick={() => onOpen(n)}>
          <span className="sr-only">{n.read ? '' : 'Unread: '}</span><Sentence n={n} />
        </button>
        <div className="small muted">{n.meta ? `${n.meta} · ` : ''}{timeAgo(n.at)}</div>
        {n.kind === 'invite' && n.status === 'pending' && (
          <div className="row" style={{ marginTop: '.5rem' }}>
            <button className="btn primary sm" disabled={busy} onClick={() => onRespond(n, true)}>Accept</button>
            <button className="btn sm" disabled={busy} onClick={() => onRespond(n, false)}>Decline</button>
          </div>
        )}
        {n.kind === 'invite' && n.status === 'accepted' && (
          <div className="notice ok small row" style={{ marginTop: '.5rem' }}>
            <Icon name="checkCircle" size={16} /> <span className="grow">You're on the participant list. Accepting doesn't enter the room; join when you're ready.</span>
            <Link className="btn teal sm" to={`/join?code=${n.code}`}>Join meeting</Link>
          </div>
        )}
      </div>
      {!n.read && <span className="dot-unread" aria-hidden="true" />}
    </li>
  );
}

export default function Notifications() {
  const { items, error, refresh, markRead, markAll, respond, restore, unread } = useNotifications();
  const { toast } = useToast();
  const nav = useNavigate();
  const [tab, setTab] = useState('all');
  const [busyId, setBusyId] = useState(null);

  const list = (items || []).filter((n) => tab === 'all' || n.type === tab);
  const count = (key) => (items || []).filter((n) => !n.read && (key === 'all' || n.type === key)).length;
  const groups = [['Today', list.filter((n) => isToday(n.at))], ['Earlier', list.filter((n) => !isToday(n.at))]].filter(([, g]) => g.length);

  async function open(n) {
    if (!n.read) markRead(n.id);
    nav(destination(n));
  }

  async function onRespond(n, accept) {
    setBusyId(n.id);
    try {
      await respond(n.id, accept);
      if (accept) toast({ message: `You accepted the invitation to ${n.target}.` });
      else toast({ message: 'Invitation declined.', action: { label: 'Undo', onClick: () => restore(n) } });
    } catch (e) {
      toast({ tone: 'error', message: e.message, action: { label: 'Retry', onClick: () => onRespond(n, accept) } });
    }
    setBusyId(null);
  }

  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <div className="row spread">
        <h1 style={{ margin: 0 }}>Notifications</h1>
        <button className="link-btn row" style={{ gap: '.3rem' }} onClick={markAll} disabled={!unread}><Icon name="check" size={16} /> Mark all read</button>
      </div>

      <div className="tabs" role="tablist" aria-label="Filter notifications">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}{count(k) > 0 && <span className="n" aria-label={`${count(k)} unread`}>{count(k)}</span>}
          </button>
        ))}
      </div>

      {error && <div className="notice bad row">Couldn't load notifications. <button className="btn sm" onClick={refresh}>Retry</button></div>}
      {!items && !error && <div className="card"><SkeletonRows rows={3} label="Loading notifications" /></div>}
      {items && list.length === 0 && <Empty icon="bell" title="No notifications here">No notifications in this filter. You're all caught up.</Empty>}
      {groups.map(([label, g]) => (
        <section key={label} aria-label={label}>
          <h2 className="eyebrow">{label}</h2>
          <ul className="notif-list">{g.map((n) => <Item key={n.id} n={n} busy={busyId === n.id} onOpen={open} onRespond={onRespond} />)}</ul>
        </section>
      ))}
    </div>
  );
}
