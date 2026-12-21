import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AskPanel from '../components/AskPanel.jsx';
import SummaryPanel from '../components/SummaryPanel.jsx';
import TranscriptTools from '../components/TranscriptTools.jsx';
import { Badge, Skeleton, fmtDate, fmtMin } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getMeeting } from '../services/api.js';
import { NotFoundView } from './ServerError.jsx';

// Guest-accessible page: no sign-in is needed for published public meetings
export default function PublicMeetingDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const [m, setM] = useState(undefined);
  const [active, setActive] = useState(null);
  const [chat, setChat] = useState([]);
  useEffect(() => { getMeeting(id).then(setM); }, [id]);

  if (m === undefined) return <div className="wrap"><Skeleton lines={5} label="Loading meeting" /></div>;
  // Unpublished or missing meetings look the same to the public, so nothing leaks about private meetings
  if (!m || !m.published) return <NotFoundView signedIn={!!user} />;

  return (
    <div className="wrap stack">
      <p className="small"><Link to="/public">Public meetings</Link> / {m.title}</p>
      <div><h1>{m.title} <Badge tone="blue">Published</Badge></h1><p className="muted">{fmtDate(m.date)} · {fmtMin(m.minutes)} · {m.participants} participants · Hosted by {m.host}</p></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', alignItems: 'start' }}>
        <section className="card"><h2>Transcript</h2><TranscriptTools messages={m.transcript} activeId={active} onSelect={(x) => setActive(x.id)} /></section>
        <div className="stack">
          <section className="card stack"><h2>Published summary</h2>
            <SummaryPanel meeting={m} readOnly initialType={Object.keys(m.summary)[0] || 'short'} onChange={() => {}} onSource={(sid) => setActive(sid)} />
          </section>
          <section className="card"><h2>Ask AI</h2><p className="small muted">Open to everyone for published public meetings. Private meetings need <Link to="/signin">sign in</Link> and host authorisation.</p>
            <AskPanel meetingId={m.id} meetingTitle={m.title} messages={chat} onMessages={setChat} onSource={(s) => setActive(s.id)} /></section>
        </div>
      </div>
    </div>
  );
}
