import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Badge, Empty, Skeleton, fmtDate, fmtMin } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { listMeetings } from '../services/api.js';

export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [ms, setMs] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); listMeetings({ days: 365 }).then(setMs).catch((e) => setError(e.message)); };
  useEffect(load, []);
  const live = ms?.filter((m) => m.status === 'live') || [];
  const past = ms?.filter((m) => m.status !== 'live').slice(0, 4) || [];
  const stats = ms && [
    ['Meetings', ms.length, 'In your history'],
    ['Hours in meetings', (ms.reduce((a, m) => a + m.minutes, 0) / 60).toFixed(1), 'Across all meetings'],
    ['Sentences in transcripts', ms.reduce((a, m) => a + m.sentences, 0), 'Accepted sentences'],
    ['Summaries generated', ms.filter((m) => m.hasSummary).length, 'On demand only'],
  ];
  return (
    <div className="stack">
      <div><h1>Namaste, {user.name.split(' ')[0]} <span lang="ne">नमस्ते</span></h1><p className="muted">{live.length ? `You have ${live.length} meeting${live.length > 1 ? 's' : ''} live now.` : 'No meetings are live right now.'}</p></div>
      <div className="grid g3">
        <Link className="card" style={{ background: 'var(--brand)', color: '#fff', textDecoration: 'none' }} to="/meetings/new"><Icon name="video" size={24} /><h3 style={{ marginTop: '.5rem' }}>New meeting</h3>Start instantly</Link>
        <Link className="card" style={{ textDecoration: 'none', color: 'inherit' }} to="/join"><Icon name="join" size={24} /><h3 style={{ marginTop: '.5rem' }}>Join with code</h3><span className="muted">Enter room code</span></Link>
        <Link className="card" style={{ textDecoration: 'none', color: 'inherit' }} to="/assistant"><Icon name="ai" size={24} /><h3 style={{ marginTop: '.5rem' }}>Ask AI</h3><span className="muted">About a transcript</span></Link>
      </div>
      {error && <div className="notice bad row">Couldn't load your meetings. <button className="btn sm" onClick={load}>Retry</button></div>}
      {!ms && !error && <Skeleton lines={4} label="Loading your meetings" />}
      {ms && ms.length === 0 && (
        <Empty icon="video" title="No meetings yet" actions={<><Link className="btn primary" to="/meetings/new">New meeting</Link><Link className="btn" to="/join">Join</Link></>}>
          Start your first meeting or join one with a room code.
        </Empty>
      )}
      {ms && ms.length > 0 && (
        <>
          <div className="grid g4">{stats.map(([t, v, s]) => <div className="card stat" key={t}><span className="muted small">{t}</span><b>{v}</b><span className="small muted">{s}</span></div>)}</div>
          <div className="grid g2">
            <section className="card"><h2>Active meetings {live.length > 0 && <Badge tone="red">{live.length} live</Badge>}</h2>
              {live.length === 0 ? <p className="muted">Nothing is live. Start a meeting to begin.</p> : live.map((m) => (
                <div className="card" style={{ background: '#f8fafc', marginTop: '.6rem' }} key={m.id}><strong>{m.title}</strong><p className="small muted">{m.people.length} participants · {fmtMin(m.minutes)}{m.visibility === 'public' && ' · Public'}</p>
                  <button className="btn teal sm" onClick={() => { sessionStorage.setItem('skt.join', JSON.stringify({ name: user.name, mode: 'sign' })); nav(`/room/${m.code}`); }}>Rejoin</button></div>))}
            </section>
            <section className="card"><div className="row spread"><h2>Recent meetings</h2><Link to="/history">View all</Link></div>
              {past.length === 0 && <p className="muted">Ended meetings appear here.</p>}
              {past.map((m) => <Link key={m.id} to={`/history/${m.id}`} className="row spread" style={{ padding: '.6rem 0', borderBottom: '1px solid var(--line)', textDecoration: 'none', color: 'inherit' }}>
                <span><strong>{m.title}</strong><br /><span className="small muted">{fmtDate(m.date)} · {fmtMin(m.minutes)} · {m.people.length} people</span></span>
                <Badge tone={m.published ? 'blue' : m.hasSummary ? 'teal' : ''}>{m.published ? 'Published' : m.hasSummary ? 'Summary ready' : 'No summary'}</Badge></Link>)}
            </section>
          </div>
        </>)}
    </div>
  );
}
