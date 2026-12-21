import { useEffect, useId, useRef } from 'react';
import Icon from './Icon.jsx';

export const Badge = ({ tone = '', children, ...rest }) => <span className={`badge ${tone}`} {...rest}>{children}</span>;

// Source labels always use text plus an icon, never colour alone
const SRC = { sign: ['teal', 'Sign', 'hand'], speech: ['blue', 'Speech', 'mic'], typed: ['purple', 'Typed', 'keyboard'] };
export const SourceBadge = ({ source }) => {
  const [tone, label, icon] = SRC[source] || ['', source, null];
  return <Badge tone={tone}>{icon && <Icon name={icon} size={12} />}{label}</Badge>;
};

export function Field({ label, error, hint, children }) {
  const id = useId();
  const child = children({ id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': error ? `${id}-e` : hint ? `${id}-h` : undefined });
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {child}
      {error ? <div id={`${id}-e`} className="err" role="alert">{error}</div> : hint ? <div id={`${id}-h`} className="hint">{hint}</div> : null}
    </div>
  );
}

export const Toggle = ({ label, hint, checked, onChange, disabled }) => {
  const id = useId();
  return (
    <div className="toggle">
      <label htmlFor={id} style={{ margin: 0 }}>{label}{hint && <span className="hint" style={{ display: 'block', fontWeight: 400 }}>{hint}</span>}</label>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Accessible modal: moves focus inside, traps Tab, closes on Escape, and returns focus to the opener
export function Modal({ title, children, actions, onClose, tone }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement;
    const node = ref.current;
    (node.querySelector('[data-autofocus]') || node.querySelector(FOCUSABLE))?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key !== 'Tab') return;
      const items = [...node.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    node.addEventListener('keydown', onKey);
    document.body.dataset.modal = 'open';
    return () => { node.removeEventListener('keydown', onKey); delete document.body.dataset.modal; opener?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal ${tone || ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        <div className="stack">{children}</div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>{actions}</div>
      </div>
    </div>
  );
}

export const Empty = ({ title, icon, children, actions }) => (
  <div className="empty">
    {icon && <span className="empty-icon"><Icon name={icon} size={28} /></span>}
    <strong style={{ color: 'var(--ink)', display: 'block' }}>{title}</strong>
    <div>{children}</div>
    {actions && <div className="row" style={{ justifyContent: 'center', marginTop: '.7rem' }}>{actions}</div>}
  </div>
);

export const Skeleton = ({ lines = 3, label = 'Loading' }) => (
  <div aria-busy="true" aria-label={label}>
    {Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ width: `${95 - i * 15}%` }} />)}
  </div>
);

export const SkeletonRows = ({ rows = 2, label = 'Loading' }) => (
  <div aria-busy="true" aria-label={label} className="stack">
    {Array.from({ length: rows }, (_, i) => (
      <div className="row" key={i} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div className="skel" style={{ width: 40, height: 40, borderRadius: '50%', margin: 0, flex: 'none' }} />
        <div className="grow"><div className="skel" style={{ width: '40%' }} /><div className="skel" style={{ width: '85%' }} /></div>
      </div>
    ))}
    <span className="small muted">{label}…</span>
  </div>
);

export const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTime = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`);
export const initials = (n = '') => n.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const clock = () => new Date().toLocaleTimeString('en-GB');
export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function timeAgo(date) {
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hour${s < 7200 ? '' : 's'} ago`;
  if (s < 172800) return 'Yesterday';
  return `${Math.floor(s / 86400)} days ago`;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Removed messages are exported as placeholders so the record stays honest
export const transcriptText = (m, lines = m.transcript) => `${m.title}\n${fmtDate(m.date)}\n\n` + lines
  .map((t) => (t.removed ? `[${t.time}] [message removed]` : `[${t.time}] ${t.speaker} (${t.source})${t.edited ? ' [edited]' : ''}: ${t.text}`))
  .join('\n');
