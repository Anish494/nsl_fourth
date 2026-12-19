// Real implementations of the api.js functions, against the FastAPI backend (nsl-platform).
// api.js sends a call here when the meeting id is numeric (a backend meeting); mock ids like 'live1' stay mock.
// Permissions come from the signed-in account (bearer token) or, for guests, the moderator PIN this browser holds.
import { toAnswer, toLine, toMeeting, toNotification, toPublic, toSummary } from './adapters.js';
import { credsFor, forget, myMeetingIds, pinFor, remember } from './creds.js';
import { ApiError } from './errors.js';
import { request } from './http.js';
import { getToken } from './session.js';

export const isReal = (id) => /^\d+$/.test(String(id ?? ''));
const NOT_YET = "This isn't available for backend meetings yet.";

// The server decides who may do what (the signed-in account, or the PIN for guests); send the PIN when this browser has one
const pinOf = (id) => pinFor(id) || undefined;

const randomPin = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

/* ---------- Meetings ---------- */

export async function getMeeting(id) {
  try {
    const [m, messages] = await Promise.all([
      request(`/meetings/${id}`, { pin: pinFor(id) }),
      request(`/meetings/${id}/messages`),
    ]);
    return toMeeting(m, messages, credsFor(id));
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

// "My meetings": the ones this browser created or joined, plus (when signed in) the account's own and joined meetings
export async function listMeetings() {
  const ids = myMeetingIds();
  if (!ids.length && !getToken()) return [];
  const rows = await request(`/meetings?ids=${ids.join(',')}`);
  const found = new Set(rows.map((m) => String(m.id)));
  ids.filter((id) => !found.has(id)).forEach(forget); // deleted on the server
  return rows.map((m) => toMeeting(m, null, credsFor(m.id)));
}

export async function listPublic() {
  return (await request('/public/meetings')).map(toPublic);
}

// The live room for a code, or null
export async function findRoom(code) {
  try {
    const room = await request(`/rooms/${encodeURIComponent(code)}`);
    if (room.status !== 'live') return null;
    return getMeeting(room.id);
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

// The PIN is made here and kept in this browser: it is what makes this user the host
export async function createMeeting(form, host) {
  const pin = randomPin();
  const m = await request('/meetings', {
    method: 'POST',
    body: {
      title: form.title, pin, description: form.description || '', host_name: host || 'Host',
      visibility: form.visibility, recording: form.recording, tts: form.tts,
      countdown: Number(form.countdown) || 0, waiting_room: !!form.waitingRoom,
      invites: form.invites || [],
    },
  });
  remember(m.id, { pin, name: host, role: 'host' });
  return toMeeting(m, [], credsFor(m.id));
}

const SETTINGS = { title: 'title', description: 'description', visibility: 'visibility', recording: 'recording', tts: 'tts', countdown: 'countdown', waitingRoom: 'waiting_room' };

export async function updateMeeting(id, patch) {
  const body = {};
  for (const [ui, api] of Object.entries(SETTINGS)) if (patch[ui] !== undefined) body[api] = ui === 'countdown' ? Number(patch[ui]) : patch[ui];
  await request(`/meetings/${id}`, { method: 'PATCH', body, pin: pinOf(id) });
  return getMeeting(id);
}

export async function deleteMeeting(id) {
  await request(`/meetings/${id}`, { method: 'DELETE', pin: pinOf(id) });
  forget(id);
  return true;
}

const action = (path) => async (id) => {
  await request(`/meetings/${id}/${path}`, { method: 'POST', pin: pinOf(id) });
  return getMeeting(id);
};
export const endMeeting = action('end');
export const publishMeeting = action('publish');
export const unpublishMeeting = action('unpublish');

/* ---------- Participants ---------- */

const EMAIL = /^\S+@\S+\.\S+$/;
const USERNAME = /^@?[a-z0-9_.]{3,30}$/i;

// An email sends an in-app invitation (they join the list when they accept); a username just adds that name
export async function addParticipant(id, { handle, role }) {
  const h = handle.trim();
  if (!EMAIL.test(h) && !USERNAME.test(h)) throw new ApiError('Enter an email address or a SanketSetu username.');
  if (EMAIL.test(h)) {
    const r = await request(`/meetings/${id}/invites`, { method: 'POST', body: { email: h, role: role === 'moderator' ? 'moderator' : 'participant' }, pin: pinOf(id) });
    if (!r.sent) throw new ApiError('That person is already invited to or in this meeting.', 409);
    return getMeeting(id);
  }
  const name = (h.includes('@') && !h.startsWith('@') ? h.split('@')[0] : h.replace(/^@/, '')).replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  await request(`/meetings/${id}/participants`, { method: 'POST', body: { name, role: role === 'moderator' ? 'moderator' : 'participant' }, pin: pinOf(id) });
  return getMeeting(id);
}

export async function renameParticipant(id, pid, name) {
  if (!name.trim()) throw new ApiError('Enter a name.');
  await request(`/meetings/${id}/participants/${pid}`, { method: 'PUT', body: { name: name.trim() }, pin: pinOf(id) });
  return getMeeting(id);
}

const participantAction = (verb, method) => async (id, pid) => {
  await request(`/meetings/${id}/participants/${pid}${verb ? `/${verb}` : ''}`, { method, pin: pinOf(id) });
  return getMeeting(id);
};
export const removeParticipant = participantAction('', 'DELETE');
export const admitParticipant = participantAction('admit', 'POST');
export const denyParticipant = participantAction('deny', 'POST');

export async function notYet() { throw new ApiError(NOT_YET, 501); }

/* ---------- Joining and the waiting room ---------- */

const UI_MODE = { sign: 'sign', speak: 'speech', type: 'typed' };
const PENDING = 'skt.backend.pending';
const pending = () => { try { return JSON.parse(sessionStorage.getItem(PENDING)) || {}; } catch { return {}; } };
const setPending = (all) => sessionStorage.setItem(PENDING, JSON.stringify(all));

export const isServerRequest = (requestId) => String(requestId).startsWith('srv:');

export async function requestJoin(code, name, { mode } = {}) {
  let room;
  try { room = await request(`/rooms/${encodeURIComponent(code)}`); } catch (e) {
    if (e.status === 404) throw new ApiError("We couldn't find that room. Check the code and try again.", 404);
    throw e;
  }
  if (room.status !== 'live') throw new ApiError('This meeting has ended.', 404);
  if (pinFor(room.id)) return { status: 'admitted', room: { code: room.code } }; // the host rejoining

  const res = await request(`/rooms/${encodeURIComponent(code)}/join`, { method: 'POST', body: { name, mode: UI_MODE[mode] || 'listening' } });
  const me = { name, role: 'participant', participantId: res.participant_id };
  if (res.status === 'admitted') {
    remember(res.meeting_id, me);
    return { status: 'admitted', room: { code: res.code } };
  }
  setPending({ ...pending(), [res.request_id]: { meetingId: res.meeting_id, ...me } });
  return { status: 'waiting', requestId: `srv:${res.request_id}`, room: { title: res.title, host: res.host_name, code: res.code } };
}

export async function pollJoin(requestId) {
  const key = requestId.slice(4);
  const { status } = await request(`/join-requests/${key}`);
  if (status !== 'waiting') {
    const all = pending();
    if (status === 'admitted' && all[key]) remember(all[key].meetingId, all[key]);
    delete all[key];
    setPending(all);
  }
  return { status };
}

export async function cancelJoin(requestId) {
  await request(`/join-requests/${requestId.slice(4)}`, { method: 'DELETE' });
  return true;
}

/* ---------- Transcript messages ---------- */

// Signed-in admitted participants post as themselves; with only the PIN the server uses the meeting's current speaker
export async function postMessage(id, { text, source, clientId }) {
  const msg = await request(`/meetings/${id}/messages`, {
    method: 'POST', body: { text, source, client_id: clientId }, pin: pinOf(id),
  });
  return toLine(msg);
}

export async function hasClientMessage(id, clientId) {
  const list = await request(`/meetings/${id}/messages`);
  return list.some((m) => m.client_id === clientId);
}

export async function editMessage(id, msgId, changes) {
  const pin = pinOf(id);
  const body = {};
  if (changes.text !== undefined) {
    if (!changes.text.trim()) throw new ApiError('A message cannot be empty. Delete it instead.');
    body.text = changes.text.trim();
  }
  if (changes.speaker !== undefined) {
    // The UI picks a speaker by name; the backend wants the participant id
    const m = await request(`/meetings/${id}`, { pin });
    const person = m.participants.find((p) => p.name === changes.speaker);
    if (!person && changes.speaker !== 'Unknown speaker') throw new ApiError('That participant is not in this meeting.');
    body.speaker_id = person ? person.id : null;
  }
  return toLine(await request(`/meetings/${id}/messages/${msgId}`, { method: 'PATCH', body, pin }));
}

export async function deleteMessage(id, msgId) {
  return toLine(await request(`/meetings/${id}/messages/${msgId}`, { method: 'DELETE', pin: pinOf(id) }));
}

export async function composeSentence(id, words) {
  return request(`/meetings/${id}/messages/compose`, { method: 'POST', body: { words }, pin: pinOf(id) });
}

/* ---------- Summaries and the AI assistant ---------- */

// The server does the work in one call; the steps only show progress while waiting
export async function generateSummary(id, type, { signal, onStep, by } = {}) {
  const pin = pinOf(id);
  onStep?.(0);
  const timers = [setTimeout(() => onStep?.(1), 700), setTimeout(() => onStep?.(2), 1600)];
  try {
    return toSummary(await request(`/meetings/${id}/summaries`, { method: 'POST', body: { type, by: by || 'Host' }, pin, signal }));
  } finally {
    timers.forEach(clearTimeout);
  }
}

// Published meetings are open to everyone; otherwise the PIN is needed (the server decides)
export async function askAI(id, question) {
  return toAnswer(await request(`/meetings/${id}/ask`, { method: 'POST', body: { question }, pin: pinFor(id) }));
}

/* ---------- Notifications (signed-in users only) ---------- */

export async function listNotifications() {
  if (!getToken()) return [];
  return (await request('/notifications')).map(toNotification);
}
export async function markNotificationRead(nid) { await request(`/notifications/${nid}/read`, { method: 'POST' }); return true; }
export async function markAllNotificationsRead() { await request('/notifications/read-all', { method: 'POST' }); return true; }
// Accept returns the updated invitation; decline returns null (the page removes it and offers Undo)
export async function respondInvitation(nid, accept) {
  const n = await request(`/notifications/${nid}/respond`, { method: 'POST', body: { accept } });
  return n ? toNotification(n) : null;
}
export async function restoreNotification(n) { await request(`/notifications/${n.id}/restore`, { method: 'POST' }); return true; }