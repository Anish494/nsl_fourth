import { useState } from 'react';
import ConfirmDialog from './ConfirmDialog.jsx';
import Icon, { Spinner } from './Icon.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useT } from '../i18n/index.jsx';

/*
  The signs behind a sentence, read-only, so the signer can see what was recognised.
  The signer reviews the whole sentence only: Accept, Edit (fix any word by typing) or Reject.
  Nothing is asked per sign.
*/
function SignedWords({ item }) {
  const tokens = item.build?.tokens || [];
  if (!tokens.length) return null;
  return (
    <p className="small muted" style={{ margin: '.45rem 0 0' }}>
      Signed: <span lang="ne">{tokens.map((tk) => tk.text).join(' · ')}</span>
      {item.build?.dropped > 0 && ` (${item.build.dropped} unclear movement${item.build.dropped > 1 ? 's' : ''} left out)`}
    </p>
  );
}

// Short description of what an edit changed, for example: added "afternoon" · 54 characters
function diffNote(before, after) {
  const words = (t) => t.toLowerCase().replace(/[.,!?।;:"“”]/g, '').split(/\s+/).filter(Boolean);
  const a = words(before);
  const b = words(after);
  const added = b.filter((w) => !a.includes(w));
  const removed = a.filter((w) => !b.includes(w));
  const parts = [];
  if (added.length) parts.push(`added “${added.slice(0, 3).join(' ')}”${added.length > 3 ? '…' : ''}`);
  if (removed.length) parts.push(`removed “${removed.slice(0, 3).join(' ')}”${removed.length > 3 ? '…' : ''}`);
  return `${parts.length ? `Changed: ${parts.join(', ')}` : 'No changes yet'} · ${after.length} characters`;
}

function EditBox({ r, item, isHead, t }) {
  return (
    <div>
      <label htmlFor={`edit-${item.id}`} className="sr-only">Edit sentence</label>
      <textarea id={`edit-${item.id}`} lang="ne" autoFocus value={r.editing.draft} onChange={(e) => r.setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) r.saveEdit(); if (e.key === 'Escape') r.cancelEdit(); }} />
      <div className="diff-note" aria-live="polite">{diffNote(item.original || item.text, r.editing.draft)}</div>
      <div className="row" style={{ marginTop: '.5rem' }}>
        <button className="btn primary" disabled={!r.editing.draft.trim() || item.status === 'sending'} onClick={r.saveEdit}>{isHead ? t('review.saveSend') : t('review.saveQueued')}</button>
        <button className="btn" onClick={r.cancelEdit}>{t('review.cancelEdit')}</button>
      </div>
    </div>
  );
}

function Outcome({ r, voiceLabel, spokenIds, onEditMessage, onReplay, t }) {
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const o = r.outcome;
  if (!o) return null;

  if (o.type === 'rejected') {
    return (
      <div className="outcome rejected" role="status">
        <Icon name="ban" />
        <div className="grow"><strong className="danger-text">{t('review.rejected')}</strong><div className="gone" lang="ne">{o.item.text}</div></div>
        {r.canUndo && <button className="btn sm" onClick={r.undo}><Icon name="undo" size={14} /> {t('review.undo')}</button>}
      </div>
    );
  }

  const msg = o.message;
  async function save() {
    setBusy(true);
    const ok = await onEditMessage(msg.id, edit);
    setBusy(false);
    if (ok) setEdit(null);
  }
  return (
    <div className="outcome accepted" role="status">
      <Icon name="checkCircle" />
      <div className="grow">
        <strong>{t(o.auto ? 'review.autoAccepted' : 'review.accepted', { t: msg.time })}</strong>
        {edit === null ? <div lang="ne">{msg.text}</div> : (
          <div className="t-edit">
            <label htmlFor="edit-sent" className="sr-only">Edit sent message</label>
            <textarea id="edit-sent" autoFocus value={edit} onChange={(e) => setEdit(e.target.value)} />
            <p className="small muted" style={{ margin: '.3rem 0' }}>The message is marked “edited” for everyone. It isn't spoken again; use Replay if you want it heard.</p>
            <div className="row"><button className="btn primary sm" disabled={busy || !edit.trim()} onClick={save}>{busy ? 'Saving…' : 'Save'}</button><button className="btn sm" onClick={() => setEdit(null)}>Cancel</button></div>
          </div>
        )}
        {spokenIds.has(msg.id) && <div className="small row" style={{ gap: '.3rem' }}><Icon name="volume" size={14} /> {t('review.spoken', { v: voiceLabel })}</div>}
      </div>
      {edit === null && (
        <div className="row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '.3rem' }}>
          <button className="btn sm" onClick={() => setEdit(msg.text)}>{t('review.editMessage')}</button>
          {onReplay && <button className="btn ghost sm" onClick={() => onReplay(msg)}><Icon name="replay" size={14} /> Replay</button>}
          <button className="btn ghost sm" aria-label="Dismiss" onClick={r.dismissOutcome}><Icon name="x" size={14} /></button>
        </div>
      )}
    </div>
  );
}

// Private review panel. `r` comes from useSentenceReview().
export default function SentenceReview({ r, offline, voiceLabel, spokenIds = new Set(), onEditMessage, onReplay }) {
  const { settings } = useSettings();
  const { t } = useT();
  const [confirmAll, setConfirmAll] = useState(false);
  const { head, queue, editing } = r;
  const multi = queue.length > 1;

  let status = null;
  if (head) {
    if (offline) status = <span className="pill paused"><Icon name="wifiOff" size={12} /> {t('review.offlinePaused')}</span>;
    else if (editing) status = <span className="pill paused"><Icon name="pause" size={12} /> {t('review.paused')}</span>;
    else if (head.restored) status = <span className="pill restored">{t('review.restored')}</span>;
    else if (head.status === 'sending') status = <span className="small row" style={{ gap: '.3rem' }}><Spinner size={14} /> {t('review.sending')}</span>;
    else if (r.auto) status = <strong className="small">{t('review.autoIn', { s: Math.ceil(r.remaining) })}</strong>;
    else status = <span className="small muted">{t('review.manual')}</span>;
  }

  const actions = (item, isHead) => (
    <div className="row">
      {isHead && <button className="btn teal" disabled={item.status === 'sending' || offline} onClick={() => r.accept(item.id)}><Icon name="check" /> {multi ? t('review.acceptShort') : t('review.accept')}</button>}
      <button className="btn" disabled={item.status === 'sending'} onClick={() => r.startEdit(item.id)}><Icon name="edit" /> {t('review.edit')}</button>
      <button className="btn" style={{ color: 'var(--bad)', borderColor: '#fda29b' }} disabled={item.status === 'sending'} onClick={() => r.reject(item.id)}><Icon name="x" /> {t('review.reject')}</button>
    </div>
  );

  return (
    <section className={`review ${editing ? 'editing' : ''}`} aria-labelledby="review-title">
      <div className="review-head">
        <span className="row" style={{ gap: '.4rem' }}>
          <h2 id="review-title" className="row" style={{ gap: '.35rem', margin: 0, fontSize: '1rem' }}><Icon name="lock" /> {t('review.title')}</h2>
          <span className="pill private">{t('review.private')}</span>
        </span>
        <span aria-live="polite">{status}</span>
      </div>

      {!head && !r.outcome && <p className="muted" style={{ margin: '.7rem 0 0' }}>{t('review.empty')}</p>}

      {head && !multi && (
        <div style={{ marginTop: '.6rem' }}>
          {editing?.id === head.id ? <EditBox r={r} item={head} isHead t={t} /> : (
            <>
              <div className="sentence" lang="ne">{head.text}{head.rebuilding && <Spinner size={14} />}</div>
              <SignedWords item={head} />
              {r.counting && <div className="bar" role="progressbar" aria-label="Time left before auto-accept" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(r.progress * 100)}><i style={{ width: `${r.progress * 100}%` }} /></div>}
              {head.confidence < 0.7 && <p className="notice warn small" style={{ marginTop: '.5rem' }}>Low confidence. Check this sentence carefully. The score is the model's estimate, not proof that it's right.</p>}
              <div className="row spread" style={{ marginTop: '.6rem' }}>
                {actions(head, true)}
                <span className="small muted">{settings.showConfidence && `Confidence ${Math.round(head.confidence * 100)}% · `}Editing pauses the timer</span>
              </div>
            </>
          )}
        </div>
      )}

      {multi && (
        <>
          <div className="row spread" style={{ marginTop: '.6rem' }}>
            <span><strong>{t('review.waiting', { n: queue.length })}</strong> <span className="small muted">{r.auto ? t('review.inOrder') : t('review.inOrderManual')}</span></span>
            <button className="link-btn small" disabled={offline || !!editing} onClick={() => setConfirmAll(true)}>{t('review.acceptAll')}</button>
          </div>
          <ol className="q-list">
            {queue.map((item, i) => (
              <li key={item.id} className={`q-item ${i === 0 ? 'active' : ''}`}>
                <span className="q-num" aria-hidden="true">{i + 1}</span>
                {editing?.id === item.id ? <div className="grow"><EditBox r={r} item={item} isHead={i === 0} t={t} /></div> : (
                  <>
                    <span className="q-text" lang="ne">{item.text}{item.edited && <span className="badge amber" style={{ marginLeft: '.4rem' }}>edited</span>}</span>
                    {i === 0 ? (r.counting ? <strong className="small" aria-label={`${Math.ceil(r.remaining)} seconds left`}>{Math.ceil(r.remaining)}s</strong> : null) : <span className="small muted">{t('review.queued')}</span>}
                    {actions(item, i === 0)}
                    {i === 0 && <div style={{ flexBasis: '100%' }}><SignedWords item={item} /></div>}
                  </>
                )}
              </li>
            ))}
          </ol>
        </>
      )}

      {head?.status === 'error' && (
        <div className="notice bad small row" style={{ marginTop: '.6rem' }} role="alert">
          <span className="grow">{t('review.failed')} {head.error && `(${head.error})`}</span>
          <button className="btn sm" disabled={offline} onClick={() => r.accept(head.id)}>{t('common.retry')}</button>
        </div>
      )}

      <Outcome r={r} voiceLabel={voiceLabel} spokenIds={spokenIds} onEditMessage={onEditMessage} onReplay={onReplay} t={t} />

      {confirmAll && (
        <ConfirmDialog title={`Share all ${queue.length} sentences?`} confirmLabel={`Share ${queue.length} sentences`} onCancel={() => setConfirmAll(false)} onConfirm={() => { setConfirmAll(false); r.acceptAll(); }}>
          <p>Every sentence waiting in your review will be added to the shared transcript, in order{settings.tts ? ', and spoken aloud' : ''}:</p>
          <ol className="small" style={{ margin: 0, paddingLeft: '1.2rem' }}>{queue.map((q) => <li key={q.id} lang="ne">{q.text}</li>)}</ol>
        </ConfirmDialog>
      )}
    </section>
  );
}


