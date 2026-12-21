import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import { Badge, Skeleton } from '../components/ui.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  addParticipant, admitParticipant, denyParticipant, getMeeting, removeParticipant,
  renameParticipant, requestVoiceRep, respondVoiceRep, setMutedByHost,
} from '../services/api.js';
import { NotFoundView } from './ServerError.jsx';

// Mode is shown, never edited here: each participant chooses how they take part.
const MODE = { sign: ['hand', 'Sign'], speech: ['mic', 'Speech'], typed: ['keyboard', 'Typed'], listening: ['micOff', 'Listening'] };
const ROLE = { host: 'Moderator', moderator: 'Moderator', participant: 'Participant' };

export default function Participants() {
  const { id } = useParams();
  const { toast } = useToast();
  const [m, setM] = useState(undefined);
  const [handle, setHandle] = useState('');
  const [role, setRole] = useState('participant');
  const [addError, setAddError] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState('');

  useEffect(() => { getMeeting(id).then(setM); }, [id]);

  if (m === undefined) return <Skeleton lines={6} label="Loading participants" />;
  if (!m) return <NotFoundView signedIn />;
  const manager = m.myRole === 'host' || m.myRole === 'moderator';
  const nameOf = (pid) => m.people.find((p) => p.id === pid)?.name || 'Unknown';

  // Runs an API call, applies the returned meeting, and reports errors with a retry
  async function run(key, fn, success) {
    setBusy(key);
    try { const next = await fn(); setM(next); if (success) toast({ message: success }); return true; } catch (e) {
      toast({ tone: 'error', message: e.message, action: { label: 'Retry', onClick: () => run(key, fn, success) } });
      return false;
    } finally { setBusy(''); }
  }

  async function add(e) {
    e.preventDefault();
    setAddError('');
    if (!handle.trim()) return setAddError('Enter an email address or a SanketSetu username.');
    setBusy('add');
    try { setM(await addParticipant(id, { handle, role })); toast({ message: 'Invitation sent.' }); setHandle(''); } catch (err) { setAddError(err.message); }
    setBusy('');
  }

  async function saveName() {
    if (!editing.name.trim()) return;
    if (await run(`name-${editing.id}`, () => renameParticipant(id, editing.id, editing.name), 'Name updated.')) setEditing(null);
  }

  return (
    <div className="stack" style={{ maxWidth: 1040 }}>
      <div className="page-head">
        <div className="row"><Link to={`/meetings/${id}/settings`} className="row small" style={{ gap: '.2rem' }}><Icon name="arrowLeft" size={16} /> Meeting settings</Link><h1 style={{ margin: 0 }}>Participants</h1></div>
        <p className="muted" style={{ margin: 0 }}>{m.title}</p>
      </div>
      {!manager && <div className="notice warn">You can see who is here. Only the host or a moderator can change participants.</div>}

      {manager && m.waiting.length > 0 && (
        <section className="waiting-box" aria-labelledby="h-wait">
          <h2 id="h-wait" className="row" style={{ gap: '.4rem', color: '#7a2e0e', margin: 0 }}><Icon name="hourglass" /> Waiting to join ({m.waiting.length})</h2>
          {m.waiting.map((w) => (
            <div className="waiting-row" key={w.id}>
              <span className="grow"><strong>{w.name}</strong> <span className="muted">· {w.detail}</span></span>
              <button className="btn teal sm" disabled={!!busy} onClick={() => run(`w-${w.id}`, () => admitParticipant(id, w.id), `${w.name} was admitted.`)}>Admit</button>
              <button className="btn sm" disabled={!!busy} onClick={() => run(`w-${w.id}`, () => denyParticipant(id, w.id), `${w.name} was not admitted.`)}>Deny</button>
            </div>
          ))}
        </section>
      )}

      {manager && (
        <form className="card" onSubmit={add} noValidate aria-labelledby="h-add">
          <h2 id="h-add" style={{ fontSize: '.95rem' }}>Add participant</h2>
          <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div className="grow" style={{ minWidth: 220 }}>
              <label htmlFor="add-h" className="sr-only">Email or SanketSetu username</label>
              <input id="add-h" type="text" placeholder="Email or SanketSetu username" value={handle} aria-invalid={addError ? 'true' : undefined} aria-describedby={addError ? 'add-e' : undefined} onChange={(e) => { setHandle(e.target.value); setAddError(''); }} />
              {addError && <div id="add-e" className="err" role="alert">{addError}</div>}
            </div>
            <label htmlFor="add-r" className="sr-only">Role</label>
            <select id="add-r" style={{ width: 150 }} value={role} onChange={(e) => setRole(e.target.value)}><option value="participant">Participant</option><option value="moderator">Moderator</option></select>
            <button className="btn primary" disabled={busy === 'add'}><Icon name="userPlus" /> {busy === 'add' ? 'Adding…' : 'Add'}</button>
          </div>
        </form>
      )}

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="t people">
          <caption className="sr-only">Participants of {m.title}</caption>
          <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Mode</th><th scope="col">Speaks for them</th><th scope="col" style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {m.people.map((p) => {
              const [mi, ml] = MODE[p.mode] || MODE.listening;
              const isEditing = editing?.id === p.id;
              const canRename = manager || p.me;
              const voiceOptions = m.people.filter((x) => x.id !== p.id && x.mode === 'speech');
              return (
                <tr key={p.id} style={isEditing ? { background: '#f8fafc' } : undefined}>
                  <td data-label="Name">
                    {isEditing ? (
                      <input type="text" aria-label={`Display name for ${p.name}`} autoFocus value={editing.name} style={{ maxWidth: 220 }}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') setEditing(null); }} />
                    ) : (
                      <span className="row" style={{ gap: '.4rem' }}><strong>{p.name}</strong>{p.me && <span className="muted small">(you)</span>}{p.role === 'host' && <Badge tone="blue">Host</Badge>}{p.mutedByHost && <Badge>Muted by host</Badge>}</span>
                    )}
                  </td>
                  <td data-label="Role">{ROLE[p.role]}</td>
                  <td data-label="Mode"><span className="row" style={{ gap: '.3rem' }}><Icon name={mi} size={16} />{ml}</span></td>
                  <td data-label="Speaks for them">
                    {p.mode !== 'sign' ? <span className="muted">—</span> : (
                      <div className="stack" style={{ gap: '.3rem' }}>
                        {manager && !p.voiceRep && voiceOptions.length > 0 && (
                          <select aria-label={`Request a voice for ${p.name}`} style={{ width: 'auto', minHeight: 32, fontSize: '.85rem' }} value="" onChange={(e) => e.target.value && run(`v-${p.id}`, () => requestVoiceRep(id, p.id, e.target.value), `Request sent to ${p.name}. They need to agree first.`)}>
                            <option value="">No voice · request…</option>
                            {voiceOptions.map((o) => <option key={o.id} value={o.id}>{o.name} (voice)</option>)}
                          </select>
                        )}
                        {!p.voiceRep && (!manager || voiceOptions.length === 0) && <span className="muted">—</span>}
                        {p.voiceRep && (
                          <span className="row" style={{ gap: '.35rem' }}>
                            <span>{nameOf(p.voiceRep.byId)} (voice)</span>
                            <span className={`consent ${p.voiceRep.status}`}>{p.voiceRep.status === 'accepted' ? <><Icon name="check" size={12} /> Agreed</> : <><Icon name="hourglass" size={12} /> Waiting for consent</>}</span>
                          </span>
                        )}
                        {p.me && p.voiceRep?.status === 'pending' && (
                          <span className="row">
                            <button className="btn teal sm" onClick={() => run(`v-${p.id}`, () => respondVoiceRep(id, p.id, true), 'You agreed. Everyone can see this arrangement.')}>Agree</button>
                            <button className="btn sm" onClick={() => run(`v-${p.id}`, () => respondVoiceRep(id, p.id, false), 'You declined the voice arrangement.')}>Decline</button>
                          </span>
                        )}
                        {p.voiceRep && (manager || p.me) && p.voiceRep.status === 'accepted' && <button className="link-btn small" style={{ alignSelf: 'flex-start' }} onClick={() => run(`v-${p.id}`, () => requestVoiceRep(id, p.id, null), 'Voice arrangement ended.')}>End arrangement</button>}
                      </div>
                    )}
                  </td>
                  <td data-label="Actions" style={{ textAlign: 'right' }}>
                    {isEditing ? (
                      <span className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary sm" onClick={saveName} disabled={busy === `name-${p.id}`}>Save</button><button className="btn sm" onClick={() => setEditing(null)}>Cancel</button></span>
                    ) : p.role === 'host' ? (
                      <span className="small muted">You can't remove the host</span>
                    ) : (
                      <span className="row" style={{ justifyContent: 'flex-end', gap: '.35rem' }}>
                        {canRename && <button className="icon-btn" aria-label={`Edit ${p.name}'s display name`} onClick={() => setEditing({ id: p.id, name: p.name })}><Icon name="edit" size={16} /></button>}
                        {manager && !p.me && <button className="icon-btn" aria-pressed={p.mutedByHost} aria-label={p.mutedByHost ? `Unmute ${p.name}'s microphone` : `Mute ${p.name}'s microphone`} onClick={() => run(`m-${p.id}`, () => setMutedByHost(id, p.id, !p.mutedByHost))}><Icon name={p.mutedByHost ? 'mic' : 'micOff'} size={16} /></button>}
                        {manager && !p.me && <button className="icon-btn danger" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}><Icon name="userMinus" size={16} /></button>}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted">A signer's voice can only be represented by someone else after the signer agrees, and the arrangement is shown to everyone in the room.</p>

      {removing && (
        <ConfirmDialog title={`Remove ${removing.name}?`} danger confirmLabel="Remove" busy={busy === 'remove'} onCancel={() => setRemoving(null)}
          onConfirm={async () => { if (await run('remove', () => removeParticipant(id, removing.id), `${removing.name} was removed.`)) setRemoving(null); }}>
          <p>They'll leave the meeting immediately. Their earlier messages stay in the transcript.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
