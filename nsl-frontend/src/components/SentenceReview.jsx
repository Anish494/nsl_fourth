import Icon from './Icon.jsx';
import { useSettings } from '../context/SettingsContext.jsx';

// Private review panel. Props come from useSentenceReview().
export default function SentenceReview({ r }) {
  const { settings } = useSettings();
  const { head } = r;
  return (
    <section className="review" aria-label="Sentence review">
      <div className="row spread">
        <strong className="row" style={{ gap: '.4rem' }}><Icon name="lock" /> Sentence review <span className="badge blue">Private · only you see this</span></strong>
        {head && r.pending > 0 && <span className="badge">{r.pending} more waiting</span>}
      </div>
      {!head ? (
        <p className="muted" style={{ margin: '.7rem 0 0' }}>Recognized sentences appear here. You can keep signing while earlier ones wait.</p>
      ) : (
        <>
          <p className="small muted" style={{ margin: '.5rem 0 0' }} aria-live="polite">
            {r.editing ? 'Editing. The timer is paused.' : r.auto ? `Auto-accepting in ${Math.ceil(r.remaining)}s` : 'Manual mode. Accept to share this sentence.'}
          </p>
          {r.editing ? (
            <textarea aria-label="Edit sentence" autoFocus value={r.draft} onChange={(e) => r.setDraft(e.target.value)} style={{ marginTop: '.5rem' }} />
          ) : (
            <div className="sentence" lang="ne">{head.text}</div>
          )}
          {!r.editing && r.auto && <div className="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(r.progress * 100)}><i style={{ width: `${r.progress * 100}%` }} /></div>}
          {head.confidence < 0.7 && !r.editing && <p className="notice warn small">Low confidence. Please check this sentence carefully.</p>}
          <div className="row spread" style={{ marginTop: '.6rem' }}>
            <div className="row">
              {r.editing ? (
                <><button className="btn teal" onClick={r.saveEdit}><Icon name="check" /> Save edit</button><button className="btn" onClick={r.cancelEdit}>Cancel</button></>
              ) : (
                <><button className="btn teal" onClick={r.acceptNow}><Icon name="check" /> Accept now</button>
                  <button className="btn" onClick={r.startEdit}><Icon name="edit" /> Edit</button>
                  <button className="btn" style={{ color: 'var(--danger)' }} onClick={r.reject}><Icon name="x" /> Reject</button></>
              )}
            </div>
            <span className="small muted">{settings.showConfidence && `Confidence ${Math.round(head.confidence * 100)}% · `}Editing pauses the timer</span>
          </div>
        </>
      )}
    </section>
  );
}
