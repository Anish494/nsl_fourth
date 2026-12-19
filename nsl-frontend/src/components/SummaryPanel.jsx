import { useEffect, useRef, useState } from 'react';
import ConfirmDialog from './ConfirmDialog.jsx';
import Icon, { Spinner } from './Icon.jsx';
import { Empty, copyText, fmtDateTime } from './ui.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { generateSummary } from '../services/api.js';

export const TYPES = [['short', 'Short'], ['detailed', 'Detailed'], ['keypoints', 'Key points'], ['decisions', 'Decisions'], ['actions', 'Action items']];
const STEPS = (n, type) => [`Collected ${n} sentences`, 'Grouped by topic', `Writing ${TYPES.find((t) => t[0] === type)[1].toLowerCase()} summary`];

const asText = (s) => (s.items ? s.items.map((i) => `• ${i.task} (${i.person}${i.due ? `, due ${i.due}` : ''}) [${i.time}]`).join('\n') : s.text);

/*
  Summary states (page 24): no transcript → ready → generating (with Cancel) → generated → regenerate (confirm) → error.
  Summaries are only created when someone presses Generate. Each result is labelled AI-generated and never shown as an
  official record. Removed messages are excluded by the server.
*/
export default function SummaryPanel({ meeting, user, onChange, onSource, initialType = 'short', readOnly = false }) {
  const { toast } = useToast();
  const [type, setType] = useState(initialType);
  const [phase, setPhase] = useState('idle'); // idle | generating | error
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(() => new Set());
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);

  const lines = meeting.transcript.filter((t) => !t.removed);
  const speakers = new Set(lines.map((l) => l.speaker)).size;
  const summary = meeting.summary?.[type];
  const changesSince = summary ? Math.max(0, (meeting.transcriptVersion || 0) - (summary.version || 0)) : 0;
  const available = readOnly ? TYPES.filter(([k]) => meeting.summary?.[k]) : TYPES;

  async function run() {
    setConfirm(false);
    setPhase('generating');
    setStep(0);
    setError('');
    controller.current = new AbortController();
    try {
      const result = await generateSummary(meeting.id, type, { signal: controller.current.signal, onStep: setStep, by: user?.name });
      onChange({ ...meeting.summary, [type]: result });
      setPhase('idle');
    } catch (e) {
      if (e.name === 'AbortError') { setPhase('idle'); toast({ tone: 'info', message: 'Summary cancelled. Nothing was changed.' }); return; }
      setError(e.status === 0 ? 'The service could not be reached.' : e.message || 'The service timed out.');
      setPhase('error');
    }
  }

  if (!meeting.recording) return <Empty icon="doc" title="Transcript recording was off">No transcript was stored, so there is nothing to summarise.</Empty>;

  return (
    <div className="stack">
      {available.length > 0 && (
        <div className="chips" role="tablist" aria-label="Summary type">
          {available.map(([k, l]) => <button key={k} role="tab" aria-selected={type === k} className="chip" disabled={phase === 'generating'} onClick={() => { setType(k); setPhase('idle'); }}>{l}</button>)}
        </div>
      )}

      {lines.length === 0 && (
        <Empty icon="doc" title="Nothing to summarise" actions={<button className="btn" disabled>Generate Summary</button>}>
          This meeting has no accepted sentences. Transcripts appear after people share.
        </Empty>
      )}

      {lines.length > 0 && phase === 'generating' && (
        <div aria-live="polite">
          <p className="row" style={{ gap: '.4rem', fontWeight: 700, margin: 0 }}><Spinner /> Reading transcript…</p>
          <div className="bar" style={{ height: 6, background: '#e2e8f0', borderRadius: 4, overflow: 'hidden', margin: '.5rem 0' }}><i style={{ display: 'block', height: '100%', width: `${((step + 1) / 3) * 100}%`, background: 'var(--teal)', transition: 'width .3s' }} /></div>
          <ul className="steps">{STEPS(lines.length, type).map((s, i) => <li key={s} className={i > step ? 'todo' : ''}>{i < step ? <Icon name="check" size={14} /> : i === step ? <Spinner size={14} /> : <Icon name="clock" size={14} />} {s}</li>)}</ul>
          <button className="btn sm" onClick={() => controller.current?.abort()}>Cancel</button>
        </div>
      )}

      {lines.length > 0 && phase === 'error' && (
        <div className="rec-card bad" role="alert">
          <p className="row danger-text" style={{ gap: '.35rem', margin: 0, fontWeight: 700 }}><Icon name="alertCircle" /> Couldn't generate summary</p>
          <p style={{ margin: '.3rem 0 .6rem' }}>{error} Your transcript is safe.</p>
          <button className="btn primary" onClick={run}>Try again</button>
        </div>
      )}

      {lines.length > 0 && phase === 'idle' && summary && (
        <div className="stack" style={{ gap: '.6rem' }}>
          <span className="ai-label"><Icon name="ai" size={12} /> AI-generated · not an official or verified record</span>
          {summary.items ? (
            summary.items.length === 0 ? <p className="muted">No action items were found in this transcript.</p> : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="stack">
                {summary.items.map((it) => (
                  <li key={it.id} className="action-item">
                    <input type="checkbox" id={`ai-${it.id}`} checked={done.has(it.id)} onChange={() => setDone((d) => { const n = new Set(d); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n; })} aria-describedby={`ai-d-${it.id}`} />
                    <div>
                      <label htmlFor={`ai-${it.id}`} style={{ margin: 0, textDecoration: done.has(it.id) ? 'line-through' : 'none' }}>{it.task}</label>
                      <div id={`ai-d-${it.id}`} className="small muted">{it.person}{it.due ? ` · due ${it.due}` : ' · no deadline mentioned'} · {onSource ? <button className="link-btn small" onClick={() => onSource(it.sourceId)}>source {it.time}</button> : `source ${it.time}`}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : <p style={{ whiteSpace: 'pre-line', margin: 0 }}>{summary.text}</p>}
          <div className="row spread">
            <span className="small muted">Generated {fmtDateTime(summary.generatedAt)} by {summary.by}{changesSince > 0 && ` · ${changesSince} transcript change${changesSince > 1 ? 's' : ''} since`}</span>
            <span className="row">
              <button className="btn sm" onClick={async () => toast(await copyText(asText(summary)) ? { message: 'Summary copied.' } : { tone: 'error', message: "Couldn't copy." })}><Icon name="copy" size={14} /> Copy</button>
              {!readOnly && <button className="btn sm" onClick={() => setConfirm(true)}><Icon name="refresh" size={14} /> Regenerate</button>}
            </span>
          </div>
          {summary.items && <p className="small muted" style={{ margin: 0 }}>Ticking an item only marks it on this device.</p>}
        </div>
      )}

      {lines.length > 0 && phase === 'idle' && !summary && !readOnly && (
        <div className="stack" style={{ gap: '.5rem' }}>
          <Empty icon="ai" title={`No ${TYPES.find((x) => x[0] === type)[1].toLowerCase()} summary yet`}>Select a type, then generate when ready. Nothing is generated automatically.</Empty>
          <p className="small muted" style={{ margin: 0 }}>Uses {lines.length} sentences from {speakers} speaker{speakers === 1 ? '' : 's'}.</p>
          <button className="btn primary" onClick={run}><Icon name="ai" /> Generate Summary</button>
        </div>
      )}

      {readOnly && available.length === 0 && <p className="muted">The host has not generated a summary for this meeting.</p>}

      {confirm && (
        <ConfirmDialog title="Replace this summary?" confirmLabel="Regenerate" cancelLabel="Keep current" onCancel={() => setConfirm(false)} onConfirm={run}>
          <p>A new {TYPES.find((x) => x[0] === type)[1].toLowerCase()} summary will overwrite the current one.{summary && ` Transcript changes since ${fmtDateTime(summary.generatedAt)}: ${changesSince} edit${changesSince === 1 ? '' : 's'}.`}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
