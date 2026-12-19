import { useEffect, useId } from 'react';

export const Badge = ({ tone = '', children }) => <span className={`badge ${tone}`}>{children}</span>;

const SRC = { sign: ['teal', 'Sign'], speech: ['blue', 'Speech'], typed: ['purple', 'Typed'] };
export const SourceBadge = ({ source }) => <Badge tone={SRC[source]?.[0]}>{SRC[source]?.[1] || source}</Badge>;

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

export const Toggle = ({ label, hint, checked, onChange }) => {
  const id = useId();
  return (
    <div className="toggle">
      <label htmlFor={id} style={{ margin: 0 }}>{label}{hint && <span className="hint" style={{ display: 'block', fontWeight: 400 }}>{hint}</span>}</label>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
};

export function Modal({ title, children, actions, onClose }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <div className="stack">{children}</div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: '1rem' }}>{actions}</div>
      </div>
    </div>
  );
}

export const Empty = ({ title, children }) => <div className="empty"><strong style={{ color: 'var(--ink)' }}>{title}</strong><div>{children}</div></div>;
export const Skeleton = ({ lines = 3 }) => <div aria-busy="true" aria-label="Loading">{Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ width: `${95 - i * 15}%` }} />)}</div>;

export const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`);
export const initials = (n = '') => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const clock = () => new Date().toLocaleTimeString('en-GB');

export function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export const transcriptText = (m, lines = m.transcript) => `${m.title}\n${fmtDate(m.date)}\n\n` + lines.map((t) => `[${t.time}] ${t.speaker} (${t.source}): ${t.text}`).join('\n');
