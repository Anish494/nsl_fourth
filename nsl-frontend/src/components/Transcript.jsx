import { useEffect, useRef } from 'react';
import { SourceBadge, initials } from './ui.jsx';

// Transcript list. Each message keeps its speaker, time and source; selecting one highlights it.
export default function Transcript({ messages, activeId, onSelect, autoScroll = false }) {
  const end = useRef(null);
  useEffect(() => { if (autoScroll) end.current?.scrollIntoView({ block: 'end' }); }, [messages.length, autoScroll]);
  useEffect(() => { if (activeId) document.getElementById(`msg-${activeId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [activeId]);
  if (!messages.length) return <p className="muted">No messages yet.</p>;
  return (
    <div className="msgs" role="log" aria-live="polite" aria-label="Transcript">
      {messages.map((m) => (
        <button key={m.id} id={`msg-${m.id}`} className={`msg ${m.id === activeId ? 'active' : ''}`} onClick={() => onSelect && onSelect(m)} aria-pressed={m.id === activeId}>
          <span className="avatar" style={{ background: m.source === 'sign' ? 'var(--teal)' : 'var(--brand)' }}>{initials(m.speaker)}</span>
          <span>
            <span className="row" style={{ gap: '.4rem' }}>
              <strong>{m.speaker}</strong><span className="time">{m.time}</span><SourceBadge source={m.source} />{m.edited && <span className="badge amber">edited</span>}
            </span>
            <span className="bubble">{m.text}</span>
          </span>
        </button>
      ))}
      <div ref={end} />
    </div>
  );
}
