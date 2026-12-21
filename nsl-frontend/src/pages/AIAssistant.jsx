import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AskPanel from '../components/AskPanel.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, Skeleton, uid } from '../components/ui.jsx';
import { deleteConversation, listConversations, listMeetings, saveConversation } from '../services/api.js';

const when = (d) => {
  const day = new Date(d);
  const diff = Math.floor((Date.now() - day.getTime()) / 86400000);
  return diff < 1 ? 'Today' : diff < 2 ? 'Yesterday' : day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

export default function AIAssistant() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [meetings, setMeetings] = useState(null);
  const [convs, setConvs] = useState([]);
  const [active, setActive] = useState(null); // conversation
  const [meetingId, setMeetingId] = useState(params.get('meeting') || '');
  const [sessionKey, setSessionKey] = useState(() => uid()); // stays the same while one conversation is open
  const activeRef = useRef(null);
  const open = (c) => { activeRef.current = c; setActive(c); setSessionKey(c ? c.id : uid()); };

  useEffect(() => {
    Promise.all([listMeetings({ days: 365 }), listConversations()]).then(([ms, cs]) => {
      const ok = ms.filter((m) => m.recording && m.sentences > 0);
      setMeetings(ok);
      setConvs(cs.filter((c) => ok.some((m) => m.id === c.meetingId)));
      setMeetingId((cur) => cur || ok[0]?.id || '');
    });
  }, []);

  if (!meetings) return <Skeleton lines={4} label="Loading the assistant" />;
  const meeting = meetings.find((x) => x.id === (active?.meetingId || meetingId));

  function startNew(id = meetingId) { open(null); setMeetingId(id); }

  async function onMessages(messages) {
    const cur = activeRef.current;
    const conv = cur ? { ...cur, messages } : { id: uid(), meetingId: meeting.id, meetingTitle: meeting.title, title: messages[0]?.text.slice(0, 40) || 'New conversation', messages };
    activeRef.current = conv;
    setActive(conv);
    if (messages.some((m) => m.role === 'bot')) {
      await saveConversation(conv);
      setConvs((list) => [{ ...conv, updatedAt: new Date().toISOString() }, ...list.filter((c) => c.id !== conv.id)]);
    }
  }

  async function remove(c) {
    await deleteConversation(c.id);
    setConvs((list) => list.filter((x) => x.id !== c.id));
    if (active?.id === c.id) startNew(c.meetingId);
  }

  return (
    <div className="stack">
      <h1>AI Assistant</h1>
      {meetings.length === 0 ? <Empty icon="ai" title="No meetings with a transcript">Meetings that record a transcript appear here.</Empty> : (
        <div className="assistant">
          <aside className="card" aria-labelledby="conv-h">
            <div className="row spread"><h2 id="conv-h" style={{ margin: 0 }}>Conversations</h2><button className="btn primary sm" onClick={() => startNew()}><Icon name="plus" size={14} /> New</button></div>
            {convs.length === 0 ? <p className="small muted" style={{ marginTop: '.6rem' }}>Your questions and answers are kept here on this device.</p> : (
              <ul className="conv-list">
                {convs.map((c) => (
                  <li key={c.id} className="row" style={{ flexWrap: 'nowrap', gap: '.2rem' }}>
                    <button className="conv grow" aria-current={active?.id === c.id} onClick={() => open(c)}>
                      <strong style={{ display: 'block', fontSize: '.9rem' }}>{c.title}</strong>
                      <span className="small muted">{c.meetingTitle} · {when(c.updatedAt)}</span>
                    </button>
                    <button className="btn ghost sm" aria-label={`Delete conversation ${c.title}`} onClick={() => remove(c)}><Icon name="trash" size={14} /></button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="card stack">
            <div className="row spread">
              <label className="row" style={{ margin: 0 }}>Meeting
                <select style={{ width: 260 }} value={meeting?.id || ''} disabled={!!active} onChange={(e) => startNew(e.target.value)}>
                  {meetings.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                </select>
              </label>
              {active && <button className="btn sm" onClick={() => startNew(active.meetingId)}>New conversation about this meeting</button>}
            </div>
            {meeting && (
              <>
                <div className="notice small"><Icon name="shield" size={14} /> {meeting.published ? 'This meeting is published, so its assistant is open to everyone.' : "You're authorised for this private meeting as a participant. Private meetings need sign-in and access."}</div>
                <AskPanel key={sessionKey} meetingId={meeting.id} meetingTitle={meeting.title} messages={active?.messages || []} onMessages={onMessages}
                  onSource={(s) => nav(`/history/${meeting.id}?msg=${s.id}`)} />
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
