import { useState } from 'react';
import Icon from './Icon.jsx';
import { SourceBadge } from './ui.jsx';
import { askAI } from '../services/api.js';

const SUGGESTIONS = ['Who has action items?', 'List all deadlines', 'What was decided?'];

// Question box with answers and clickable source references. Used by the AI assistant and public meeting pages.
export default function AskPanel({ meetingId, onSource }) {
  const [log, setLog] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  async function ask(text) {
    const question = text.trim();
    if (!question || busy) return;
    setQ('');
    setBusy(true);
    setLog((l) => [...l, { role: 'user', text: question }]);
    try {
      const res = await askAI(meetingId, question);
      setLog((l) => [...l, { role: 'bot', ...res }]);
    } catch (e) {
      setLog((l) => [...l, { role: 'bot', text: e.message, sources: [], error: true }]);
    }
    setBusy(false);
  }

  return (
    <div className="stack">
      <div className="chat" aria-live="polite">
        {log.map((m, i) => m.role === 'user' ? <div key={i} className="me">{m.text}</div> : (
          <div key={i} className="bot">
            <p style={{ margin: 0 }}>{m.answer || m.text}</p>
            {m.sources?.length > 0 && <div className="small muted" style={{ marginTop: '.5rem' }}>Sources</div>}
            {m.sources?.map((s) => (
              <button key={s.id} className="src" onClick={() => onSource && onSource(s)}>
                <span className="small"><strong>{s.speaker}</strong> · {s.time} · <SourceBadge source={s.source} /></span><br />“{s.text}”
              </button>
            ))}
          </div>
        ))}
        {busy && <div className="bot" aria-busy="true"><div className="skel" style={{ width: 160 }} /><div className="skel" style={{ width: 100 }} /></div>}
      </div>
      <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input type="text" className="grow" aria-label="Ask about this meeting's transcript" placeholder="Ask about this meeting's transcript…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" disabled={busy || !q.trim()} aria-label="Send question"><Icon name="send" /></button>
      </form>
      <p className="small muted">Answers are based only on this transcript. Check the sources before relying on them.</p>
    </div>
  );
}
