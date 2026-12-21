import { Fragment, useState } from 'react';
import Icon from './Icon.jsx';
import { SourceBadge, uid } from './ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { askAI } from '../services/api.js';

const SUGGESTIONS = ['What was decided?', 'Who has action items?', 'List all deadlines'];

// Renders "text [1] text [2]" with superscript citation markers
function Cited({ text }) {
  return text.split(/(\[\d+\])/g).map((part, i) => (/^\[\d+\]$/.test(part) ? <sup key={i} className="cite">{part}</sup> : <Fragment key={i}>{part}</Fragment>));
}

/*
  AI assistant conversation (page 25): suggestions, typing indicator, answers with numbered citations, jump to transcript,
  empty response with Retry, and "the transcript doesn't say" instead of a guess.
  messages: [{ id, role: 'user' | 'bot', text, kind?, sources?, related?, failed?, question? }]
*/
export default function AskPanel({ meetingId, meetingTitle, messages, onMessages, onSource }) {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({});

  async function ask(text, base = messages) {
    const question = text.trim();
    if (!question || busy) return;
    setQ('');
    setBusy(true);
    const withQuestion = [...base, { id: uid(), role: 'user', text: question }];
    onMessages(withQuestion);
    let reply;
    try {
      const res = await askAI(meetingId, question, { signedIn: !!user });
      reply = res && res.answer ? { id: uid(), role: 'bot', ...res, text: res.answer } : { id: uid(), role: 'bot', failed: true, question, text: "I didn't get an answer back. Please try asking again." };
    } catch (e) {
      reply = { id: uid(), role: 'bot', failed: true, question, text: e.status === 401 || e.status === 403 ? e.message : "I didn't get an answer back. Please try asking again." , denied: e.status === 401 || e.status === 403 };
    }
    onMessages([...withQuestion, reply]);
    setBusy(false);
  }

  // Retry replaces the failed reply and its question with a fresh attempt
  const retry = (m) => {
    const idx = messages.findIndex((x) => x.id === m.id);
    ask(m.question, messages.slice(0, Math.max(0, idx - 1)));
  };

  return (
    <div className="stack">
      {messages.length === 0 && (
        <div className="state-card" style={{ padding: '.6rem 0' }}>
          <span className="state-ico ok" aria-hidden="true"><Icon name="ai" size={24} /></span>
          <strong>Ask anything about {meetingTitle}</strong>
          <div className="chips" style={{ justifyContent: 'center' }}>{SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>
        </div>
      )}

      <div className="chat" aria-live="polite">
        {messages.map((m) => (m.role === 'user' ? <div key={m.id} className="me">{m.text}</div> : (
          <div key={m.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <span className="ai-avatar" aria-hidden="true"><Icon name="ai" size={16} /></span>
            <div className={`bot ${m.kind === 'insufficient' ? 'insufficient' : ''} ${m.failed ? 'failed' : ''}`} style={{ flex: 1 }}>
              {m.kind === 'insufficient' ? <p style={{ margin: 0 }}><strong>The transcript doesn't say.</strong> Nobody mentioned that in this meeting. I'd rather not guess.</p> : <p style={{ margin: 0 }}><Cited text={m.text} /></p>}
              {m.failed && !m.denied && <button className="btn sm" style={{ marginTop: '.5rem' }} onClick={() => retry(m)}><Icon name="refresh" size={14} /> Retry</button>}
              {m.related?.length > 0 && (
                <div className="small" style={{ marginTop: '.4rem' }}>Related: {m.related.map((r) => <button key={r.id} className="link-btn small" style={{ marginRight: '.6rem' }} onClick={() => onSource?.({ id: r.id })}>{r.label}… · {r.time}</button>)}</div>
              )}
              {m.sources?.length > 0 && (
                <>
                  <div className="small muted" style={{ marginTop: '.5rem' }}>Sources</div>
                  {m.sources.map((s, i) => (
                    <div key={s.id} className="src" style={{ cursor: 'default' }}>
                      <span className="small">[{i + 1}] <strong>{s.speaker}</strong> · {s.time} · <SourceBadge source={s.source} /></span><br />“{s.text}”
                      {onSource && <><br /><button className="link-btn small" onClick={() => onSource(s)}>Jump to transcript →</button></>}
                    </div>
                  ))}
                </>
              )}
              {m.kind === 'answer' && (
                <div className="row" style={{ marginTop: '.4rem' }}>
                  <button className="icon-btn" aria-label="Helpful answer" aria-pressed={feedback[m.id] === 'up'} onClick={() => setFeedback((f) => ({ ...f, [m.id]: 'up' }))}><Icon name="thumbUp" size={14} /></button>
                  <button className="icon-btn" aria-label="Unhelpful answer" aria-pressed={feedback[m.id] === 'down'} onClick={() => setFeedback((f) => ({ ...f, [m.id]: 'down' }))}><Icon name="thumbDown" size={14} /></button>
                </div>
              )}
            </div>
          </div>
        )))}
        {busy && <div className="row" style={{ flexWrap: 'nowrap' }}><span className="ai-avatar" aria-hidden="true"><Icon name="ai" size={16} /></span><span className="typing" role="status" aria-label="The assistant is answering"><i /><i /><i /></span></div>}
      </div>

      {messages.length > 0 && <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="chip" disabled={busy} onClick={() => ask(s)}>{s}</button>)}</div>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <label htmlFor={`ask-${meetingId}`} className="sr-only">Ask about this meeting's transcript</label>
        <input id={`ask-${meetingId}`} type="text" className="grow" placeholder="Ask about this meeting's transcript…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" disabled={busy || !q.trim()} aria-label="Send question"><Icon name="send" /></button>
      </form>
      <p className="small muted" style={{ margin: 0 }}>Answers are based only on this transcript. Check the sources before relying on them.</p>
    </div>
  );
}
