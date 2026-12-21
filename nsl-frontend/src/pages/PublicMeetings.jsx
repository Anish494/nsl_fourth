import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Empty, Skeleton, fmtDate, fmtMin } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { listPublic } from '../services/api.js';

export default function PublicMeetings() {
  const [f, setF] = useState({ query: '', topic: 'all', sort: 'newest' });
  const [items, setItems] = useState(null);
  useEffect(() => {
    setItems(null);
    const t = setTimeout(() => listPublic(f).then(setItems), 200);
    return () => clearTimeout(t);
  }, [f]);

  return (
    <div className="wrap stack">
      <div><h1>Public meetings</h1><p className="muted">Published transcripts and summaries from open community meetings.</p></div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <div className="grow" style={{ position: 'relative', minWidth: 240 }}>
          <input type="search" aria-label="Search public meetings" placeholder="Search topics, speakers, keywords" value={f.query} onChange={(e) => setF({ ...f, query: e.target.value })} />
        </div>
        <select aria-label="Topic" style={{ width: 160 }} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option value="all">All topics</option>{['Health', 'Education', 'Community'].map((t) => <option key={t}>{t}</option>)}</select>
        <select aria-label="Sort" style={{ width: 160 }} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
      </div>
      {!items ? <Skeleton lines={4} /> : items.length === 0 ? <Empty title="No meetings match">Try other keywords or clear filters.</Empty> : (
        <div className="grid g3">{items.map((m) => (
          <article className="card stack" key={m.id}>
            <Badge tone="teal">{m.topic}</Badge>
            <h2 style={{ margin: 0 }}>{m.title}</h2><p className="muted small" style={{ margin: 0 }}>{m.description}</p>
            <p className="small muted" style={{ margin: 0 }}>{fmtDate(m.date)} · {fmtMin(m.minutes)} · {m.sentences} sentences</p>
            <div className="chips"><Badge>Transcript</Badge>{m.hasSummary && <Badge>Summary</Badge>}<Badge>AI</Badge></div>
            <Link className="btn primary" to={`/public/${m.id}`}><Icon name="globe" /> View meeting</Link>
          </article>))}
        </div>)}
    </div>
  );
}
