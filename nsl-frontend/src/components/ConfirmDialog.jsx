import { useId, useState } from 'react';
import { Modal } from './ui.jsx';

// Confirmation for destructive or far-reaching actions (page 28).
// confirmWord: the user must type it exactly (for example DELETE) before the action is enabled.
export default function ConfirmDialog({ title, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, confirmWord, busy = false, onConfirm, onCancel }) {
  const [typed, setTyped] = useState('');
  const id = useId();
  const ready = !confirmWord || typed.trim() === confirmWord;
  return (
    <Modal title={title} onClose={busy ? () => {} : onCancel} actions={<>
      <button className="btn" onClick={onCancel} disabled={busy} data-autofocus={confirmWord ? undefined : true}>{cancelLabel}</button>
      <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={!ready || busy} onClick={onConfirm}>{busy ? 'Working…' : confirmLabel}</button>
    </>}>
      {children}
      {confirmWord && (
        <div>
          <label htmlFor={id}>Type {confirmWord} to confirm</label>
          <input id={id} type="text" autoComplete="off" spellCheck="false" value={typed} data-autofocus onChange={(e) => setTyped(e.target.value)} />
        </div>
      )}
    </Modal>
  );
}
