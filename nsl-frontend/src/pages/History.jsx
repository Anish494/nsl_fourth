import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Badge, Empty, Skeleton, fmtDate, fmtMin } from '../components/ui.jsx';
import { listMeetings } from '../services/api.js';

export default function History() {
  const [f, setF] = useState({ query: '', visibility: 'all', days: 30 });
  const [items, setItems] = useState(null);
  useEffect(() => {
    setItems(null);
    const t = setTimeout(() => listMeetings(f).then(setItems), 200);
    return () => clearTimeout(t);
  }, [f]);
  return (
    <div className="stack">
      <h1>Meeting history</h1>
      <div className="row">
        <input className="grow" style={{ minWidth: 220 }} type="search" aria-label="Search by title or transcript text" placeholder="Search by title or transcript text" value={f.query} onChange={(e) => setF({ ...f, query: e.target.value })} />
        <select aria-label="Visibility" style={{ width: 170 }} value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="all">All visibility</option><option value="private">Private</option><option value="public">Public</option><option value="published">Published</option></select>
        <select aria-label="Period" style={{ width: 160 }} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={365}>Last year</option></select>
      </div>
      {!items ? <Skeleton lines={4} /> : items.length === 0 ? <Empty title="Nothing found">Try fewer words or a longer period.</Empty> : (
        <div className="card" style={{ padding: 0 }}>{items.map((m) => (
          <Link key={m.id} to={`/history/${m.id}`} className="row spread" style={{ padding: '.9rem 1.1rem', borderBottom: '1px solid var(--line)', textDecoration: 'none', color: 'inherit' }}>
            <span><strong>{m.title}</strong>{m.status === 'live' && <> <Badge tone="red">Live</Badge></>}<br /><span className="small muted">{fmtDate(m.date)} · {fmtMin(m.minutes)} · {m.participants} participants · {m.sentences} sentences</span></span>
            <span className="row">{m.published ? <Badge tone="blue"><Icon name="globe" size={12} /> Published</Badge> : <Badge><Icon name="lock" size={12} /> {m.visibility === 'public' ? 'Public (unpublished)' : 'Private'}</Badge>}<Badge tone={m.hasSummary ? 'teal' : ''}>{m.hasSummary ? 'Summary ready' : 'No summary'}</Badge></span>
          </Link>))}
        </div>)}
    </div>
  );
}
