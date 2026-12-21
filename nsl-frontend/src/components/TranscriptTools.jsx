import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { Badge, Empty, SourceBadge, fmtDateTime, initials } from './ui.jsx';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function Highlight({ text, query }) {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${escape(query)})`, 'gi'));
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>));
}

const ACTION = { edit: 'edited', speaker: 'changed the speaker', remove: 'removed the message' };

// Audit trail for one message: who changed what, and when
function History({ items }) {
  return (
    <ul className="history-list" aria-label="Change history">
      {items.map((h, i) => (
        <li key={i}><strong>{h.by}</strong> {ACTION[h.action]} · {fmtDateTime(h.at)}
          {h.action === 'edit' && <div className="muted">Before: “{h.from}”</div>}
          {h.action === 'speaker' && <div className="muted">{h.from} → {h.to}</div>}
        </li>
      ))}
    </ul>
  );
}

/*
  Transcript with search, filters and moderation (page 23).
  - Search highlights matches, shows the count, and steps through results.
  - Filters by source (sign, speech, typed) and by speaker.
  - Edit in place keeps the message id and marks it "edited" for everyone; the change history is kept.
  - Change speaker picks another participant or Unknown speaker.
  - Delete asks first and leaves a "message removed" placeholder; removed text is excluded from summaries and AI.
  Permissions come from the caller (canEdit, canReattribute). The server must enforce the same rules.
*/
export default function TranscriptTools({
  messages, people = [], activeId, onSelect, autoScroll = false, maxHeight, showTools = true, listId,
  canEdit = () => false, canReattribute = false, canSeeHistory = false, onEdit, onChangeSpeaker, onDelete, emptyText = 'No messages yet.',
}) {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('all');
  const [speaker, setSpeaker] = useState('all');
  const [matchIndex, setMatchIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null); // { id, draft }
  const [reassign, setReassign] = useState(null); // { id, value }
  const [confirm, setConfirm] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef(null);
  const stick = useRef(true);
  const searchId = useId();

  const current = activeId ?? selected;
  const q = query.trim();
  const speakers = useMemo(() => [...new Set([...people, ...messages.filter((m) => !m.removed).map((m) => m.speaker)])], [people, messages]);

  const shown = messages.filter((m) => (source === 'all' || m.source === source) && (speaker === 'all' || m.speaker === speaker) && (!q || (!m.removed && m.text.toLowerCase().includes(q.toLowerCase()))));
  const matches = q ? shown : [];

  useEffect(() => { setMatchIndex(0); }, [q, source, speaker]);
  useEffect(() => {
    if (!matches.length) return;
    document.getElementById(`msg-${matches[Math.min(matchIndex, matches.length - 1)].id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [matchIndex, matches.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (activeId) document.getElementById(`msg-${activeId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [activeId]);

  // Follow new messages only if the reader is already at the bottom
  useLayoutEffect(() => {
    const el = scroller.current;
    if (autoScroll && el && stick.current && !q) el.scrollTop = el.scrollHeight;
  }, [messages.length, autoScroll, q]);

  const select = (m) => { setSelected(m.id); onSelect?.(m); };
  const step = (d) => setMatchIndex((i) => (matches.length ? (i + d + matches.length) % matches.length : 0));

  async function act(fn) {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    return ok !== false;
  }

  return (
    <div className="stack" style={{ gap: '.7rem' }}>
      {showTools && (
        <div className="stack" style={{ gap: '.5rem' }}>
          <div className="searchbox" role="search">
            <Icon name="search" />
            <label htmlFor={searchId} className="sr-only">Search the transcript</label>
            <input id={searchId} type="search" placeholder="Search words or phrases" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }} />
            {q && <span className="small" aria-live="polite" style={{ whiteSpace: 'nowrap' }}><strong>{matches.length}</strong> result{matches.length === 1 ? '' : 's'}</span>}
            {matches.length > 1 && <><button className="icon-btn" style={{ border: 0 }} aria-label="Previous result" onClick={() => step(-1)}><Icon name="chevronUp" size={16} /></button><button className="icon-btn" style={{ border: 0 }} aria-label="Next result" onClick={() => step(1)}><Icon name="chevronDown" size={16} /></button></>}
          </div>
          <div className="row spread">
            <div className="chips" role="group" aria-label="Filter by source">
              {[['all', 'All sources', null], ['sign', 'Sign', 'hand'], ['speech', 'Speech', 'mic'], ['typed', 'Typed', 'keyboard']].map(([k, l, i]) => (
                <button key={k} className="chip" aria-pressed={source === k} onClick={() => setSource(k)}>{i && <Icon name={i} size={12} />} {l}</button>
              ))}
            </div>
            <select aria-label="Filter by speaker" style={{ width: 'auto', minHeight: 34 }} value={speaker} onChange={(e) => setSpeaker(e.target.value)}>
              <option value="all">All speakers</option>{speakers.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      )}

      <div ref={scroller} id={listId} tabIndex={-1} style={maxHeight ? { maxHeight, overflow: 'auto' } : undefined} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {messages.length === 0 && <p className="muted">{emptyText}</p>}
        {messages.length > 0 && shown.length === 0 && (
          <Empty icon="search" title={q ? `No results for “${q}”` : 'Nothing matches these filters'} actions={<button className="btn sm" onClick={() => { setQuery(''); setSource('all'); setSpeaker('all'); }}>Clear search and filters</button>}>
            Try another word or clear the filters.
          </Empty>
        )}
        <div className="msgs" role="log" aria-live={autoScroll ? 'polite' : 'off'} aria-label="Transcript">
          {shown.map((m) => {
            const isMatch = q && matches.includes(m);
            const isCurrentMatch = isMatch && matches[Math.min(matchIndex, matches.length - 1)] === m;
            const editable = !m.removed && canEdit(m);
            const open = current === m.id;
            return (
              <article key={m.id} id={`msg-${m.id}`} className={`t-msg ${m.removed ? 'removed' : ''} ${isMatch ? 'match' : ''} ${isCurrentMatch ? 'current-match' : ''} ${open ? 'active' : ''}`} aria-label={`${m.speaker} at ${m.time}`}>
                <span className="avatar" aria-hidden="true" style={{ background: m.source === 'sign' ? 'var(--teal)' : m.source === 'typed' ? '#475467' : 'var(--brand)' }}>{initials(m.speaker)}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <button className="select-area" onClick={() => select(m)} aria-expanded={editable ? open : undefined}>
                    <span className="row" style={{ gap: '.4rem' }}>
                      <strong>{m.removed ? 'Message removed' : m.speaker}</strong><span className="time">{m.time}</span>
                      {!m.removed && <SourceBadge source={m.source} />}
                      {m.edited && !m.removed && <Badge tone="amber">edited</Badge>}
                      {m.autoAccepted && !m.removed && <span className="small muted">auto-accepted</span>}
                      {isMatch && <span className="small" style={{ color: '#93370d', fontWeight: 600 }}>Match {matches.indexOf(m) + 1}</span>}
                    </span>
                    {editing?.id !== m.id && <span className="bubble" lang="ne">{m.removed ? 'This message was removed.' : <Highlight text={m.text} query={q} />}</span>}
                  </button>

                  {editing?.id === m.id && (
                    <div className="t-edit">
                      <label htmlFor={`e-${m.id}`} className="small"><strong>{m.speaker}</strong> · {m.time} · {m.source}</label>
                      <textarea id={`e-${m.id}`} autoFocus value={editing.draft} onChange={(e) => setEditing({ ...editing, draft: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)} />
                      <div className="row spread" style={{ marginTop: '.4rem' }}>
                        <span className="small muted">Edits are marked “edited” for everyone.</span>
                        <span className="row"><button className="btn primary sm" disabled={busy || !editing.draft.trim()} onClick={async () => { if (await act(() => onEdit(m.id, editing.draft))) setEditing(null); }}>Save</button><button className="btn sm" onClick={() => setEditing(null)}>Cancel</button></span>
                      </div>
                    </div>
                  )}

                  {reassign?.id === m.id && (
                    <div className="row" style={{ marginTop: '.4rem' }}>
                      <label htmlFor={`s-${m.id}`} className="sr-only">Attributed to</label>
                      <select id={`s-${m.id}`} style={{ width: 'auto' }} value={reassign.value} onChange={(e) => setReassign({ ...reassign, value: e.target.value })}>
                        {speakers.map((s) => <option key={s} value={s}>Attributed to: {s}</option>)}
                        <option value="Unknown speaker">Unknown speaker</option>
                      </select>
                      <button className="btn primary sm" disabled={busy || reassign.value === m.speaker} onClick={async () => { if (await act(() => onChangeSpeaker(m.id, reassign.value))) setReassign(null); }}>Save</button>
                      <button className="btn sm" onClick={() => setReassign(null)}>Cancel</button>
                    </div>
                  )}

                  {confirm === m.id && (
                    <div className="t-confirm" role="alertdialog" aria-label="Confirm delete">
                      <span className="grow small"><strong>Delete this message?</strong> It will show as “message removed” and be excluded from summaries.</span>
                      <button className="btn danger sm" disabled={busy} onClick={async () => { if (await act(() => onDelete(m.id))) setConfirm(null); }}>Delete</button>
                      <button className="btn sm" autoFocus onClick={() => setConfirm(null)}>Keep</button>
                    </div>
                  )}

                  {open && !editing && !reassign && confirm !== m.id && (editable || (canSeeHistory && m.history?.length > 0)) && (
                    <div className="t-actions">
                      {editable && <button className="btn sm" onClick={() => setEditing({ id: m.id, draft: m.text })}><Icon name="edit" size={14} /> Edit</button>}
                      {editable && canReattribute && <button className="btn sm" onClick={() => setReassign({ id: m.id, value: m.speaker })}><Icon name="users" size={14} /> Change speaker</button>}
                      {editable && <button className="btn sm" style={{ color: 'var(--bad)', borderColor: '#fda29b' }} onClick={() => setConfirm(m.id)}><Icon name="trash" size={14} /> Delete</button>}
                      {canSeeHistory && m.history?.length > 0 && <button className="btn ghost sm" aria-expanded={historyOpen === m.id} onClick={() => setHistoryOpen(historyOpen === m.id ? null : m.id)}><Icon name="history" size={14} /> History ({m.history.length})</button>}
                    </div>
                  )}
                  {historyOpen === m.id && <History items={m.history} />}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
