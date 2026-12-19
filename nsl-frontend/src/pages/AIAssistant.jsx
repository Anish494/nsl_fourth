import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AskPanel from '../components/AskPanel.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, Skeleton } from '../components/ui.jsx';
import { listMeetings } from '../services/api.js';

export default function AIAssistant() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [ms, setMs] = useState(null);
  const [id, setId] = useState(params.get('meeting') || '');
  useEffect(() => { listMeetings({ days: 365 }).then((x) => { const ok = x.filter((m) => m.recording); setMs(ok); setId((cur) => cur || ok[0]?.id || ''); }); }, []);
  if (!ms) return <Skeleton lines={4} />;
  const m = ms.find((x) => x.id === id);
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <div className="row spread"><h1>AI Assistant</h1>
        <label className="row" style={{ margin: 0 }}>Meeting <select style={{ width: 260 }} value={id} onChange={(e) => setId(e.target.value)}>{ms.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label></div>
      {!m ? <Empty title="No meetings with a transcript">Meetings that record the transcript appear here.</Empty> : (<>
        <div className="notice"><Icon name="shield" /> {m.visibility === 'private' && !m.published ? "You're authorised for this private meeting as a participant." : 'This meeting is published, so its AI is open to everyone.'}</div>
        <div className="card"><AskPanel key={m.id} meetingId={m.id} onSource={(s) => nav(`/history/${m.id}?msg=${s.id}`)} /></div>
      </>)}
    </div>
  );
}
