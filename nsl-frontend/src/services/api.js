// API used by every page. Every function is async and returns plain data.
// Backend meetings (numeric ids) go to the FastAPI backend through backend.js; the mock meetings in data.js
// (ids like 'live1') stay mock, and are only listed while VITE_DEMO is on. Functions with no backend yet
// (notifications, saved conversations) are mock only. Rules the backend enforces are noted as "Server rule".
import { CONFIG } from '../config.js';
import * as B from './backend.js';
import { MEETINGS, NOTIFICATIONS } from './data.js';
import { ApiError } from './errors.js';

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));
const db = clone(MEETINGS);
let notifications = clone(NOTIFICATIONS);
const joinRequests = new Map();
const now = () => new Date().toISOString();
const clockNow = () => new Date().toLocaleTimeString('en-GB');
const hasSummary = (m) => Object.keys(m.summary || {}).length > 0;
const valid = (m) => m.transcript.filter((t) => !t.removed);
const meta = (m) => ({ ...m, transcript: undefined, sentences: valid(m).length, hasSummary: hasSummary(m) });

export const CODE_PATTERN = /^SKT-\d{4}$/;

function find(id) {
  const m = db.find((x) => x.id === id);
  if (!m) throw new ApiError('Meeting not found.', 404);
  return m;
}
const canManage = (m) => m.myRole === 'host' || m.myRole === 'moderator';
function requireManager(m) { if (!canManage(m)) throw new ApiError('Only the host or a moderator can do this.', 403); }
function requireOnline() { if (typeof navigator !== 'undefined' && !navigator.onLine) throw new ApiError("You're offline. Nothing was sent.", 0); }
const bump = (m) => { m.transcriptVersion = (m.transcriptVersion || 0) + 1; };

/* ---------- Meetings ---------- */

// A backend that can't be reached must not empty the page while demo data is shown
const realOrEmpty = (p) => p.catch((e) => { console.warn('Backend unavailable:', e.message); return []; });

// Backend list entries have no transcript, so the search covers titles and descriptions only
export async function listMeetings({ visibility = 'all', query = '', days = 30 } = {}) {
  const [real] = await Promise.all([realOrEmpty(B.listMeetings()), wait()]);
  const q = query.trim().toLowerCase();
  const since = Date.now() - days * 86400000;
  const mock = !CONFIG.demo ? [] : db
    .filter((m) => m.myRole)
    .filter((m) => !q || m.title.toLowerCase().includes(q) || valid(m).some((t) => t.text.toLowerCase().includes(q)))
    .map(meta);
  return [...real.filter((m) => !q || `${m.title} ${m.description}`.toLowerCase().includes(q)), ...mock]
    .filter((m) => visibility === 'all' || (visibility === 'published' ? m.published : m.visibility === visibility))
    .filter((m) => new Date(m.date).getTime() >= since || m.status === 'live')
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function listPublic({ query = '', topic = 'all', sort = 'newest' } = {}) {
  const [real] = await Promise.all([realOrEmpty(B.listPublic()), wait()]);
  const q = query.trim().toLowerCase();
  const mock = !CONFIG.demo ? [] : db
    .filter((m) => m.published)
    .filter((m) => !q || [m.title, m.description, ...valid(m).map((t) => `${t.speaker} ${t.text}`)].join(' ').toLowerCase().includes(q))
    .map(meta);
  return [...real.filter((m) => !q || `${m.title} ${m.description}`.toLowerCase().includes(q)), ...mock]
    .filter((m) => topic === 'all' || m.topic === topic)
    .sort((a, b) => (sort === 'newest' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
}

export async function getMeeting(id) {
  if (B.isReal(id)) return B.getMeeting(id);
  await wait(150);
  const m = db.find((x) => x.id === id);
  return m ? clone(m) : null;
}

// Demo rooms (e.g. SKT-4821) are found in the mock; any other code is looked up on the backend
export async function findRoom(code) {
  await wait(200);
  const c = (code || '').trim().toUpperCase();
  if (!CODE_PATTERN.test(c)) return null;
  const m = CONFIG.demo ? db.find((x) => x.code === c && x.status === 'live') : null;
  return m ? clone(m) : B.findRoom(c);
}

// The room code is generated only after the meeting has been created. New meetings are always backend meetings.
export async function createMeeting(form, host) {
  requireOnline();
  return B.createMeeting(form, host);
}

// Server rule: visibility is a setting; it never publishes anything by itself.
export async function updateMeeting(id, patch) {
  if (B.isReal(id)) return B.updateMeeting(id, patch);
  await wait(450);
  requireOnline();
  const m = find(id);
  if (m.myRole !== 'host') throw new ApiError('Only the host can change meeting settings.', 403);
  if (patch.title !== undefined && !patch.title.trim()) throw new ApiError('Give the meeting a title.');
  if (patch.visibility === 'private' && m.published) throw new ApiError('This meeting is published. Unpublish it before making it private.', 409);
  const allowed = ['title', 'description', 'datetime', 'visibility', 'waitingRoom', 'tts', 'recording', 'countdown'];
  for (const k of allowed) if (patch[k] !== undefined) m[k] = patch[k];
  return clone(m);
}

// Server rule: check permission before deleting; deletion removes the transcript and summaries permanently.
export async function deleteMeeting(id) {
  if (B.isReal(id)) return B.deleteMeeting(id);
  await wait(600);
  requireOnline();
  const m = find(id);
  if (m.myRole !== 'host') throw new ApiError('Only the host can delete this meeting.', 403);
  db.splice(db.indexOf(m), 1);
  notifications = notifications.filter((n) => n.meetingId !== id);
  return true;
}

// Ending saves the transcript and keeps the meeting private until someone explicitly publishes it
export async function endMeeting(id) {
  if (B.isReal(id)) return B.endMeeting(id);
  await wait(500);
  requireOnline();
  const m = find(id);
  requireManager(m);
  m.status = 'ended';
  return clone(m);
}

export async function publishMeeting(id) {
  if (B.isReal(id)) return B.publishMeeting(id);
  await wait(500);
  requireOnline();
  const m = find(id);
  if (m.myRole !== 'host') throw new ApiError('Only the host can publish.', 403);
  if (m.visibility !== 'public') throw new ApiError('Only public meetings can be published.');
  if (m.status === 'live') throw new ApiError('End the meeting before publishing it.');
  if (!m.recording || valid(m).length === 0) throw new ApiError('There is no transcript to publish.');
  m.published = true;
  m.publishedAt = now();
  return clone(m);
}

// Unpublishing removes the meeting from the public directory and blocks public access to its transcript and AI.
// Participants keep access, and the content stays in the host's history.
export async function unpublishMeeting(id) {
  if (B.isReal(id)) return B.unpublishMeeting(id);
  await wait(500);
  requireOnline();
  const m = find(id);
  if (m.myRole !== 'host') throw new ApiError('Only the host can unpublish.', 403);
  m.published = false;
  m.publishedAt = null;
  return clone(m);
}

/* ---------- Participants (page 19) ---------- */

export async function admitParticipant(id, waitingId) {
  if (B.isReal(id)) return B.admitParticipant(id, waitingId);
  await wait(300);
  const m = find(id); requireManager(m);
  const w = m.waiting.find((x) => x.id === waitingId);
  if (!w) throw new ApiError('That request is no longer waiting.', 404);
  m.waiting = m.waiting.filter((x) => x.id !== waitingId);
  m.people.push({ id: `p${Date.now()}`, name: w.name, role: 'participant', mode: 'listening', email: w.detail.includes('@') ? w.detail : '', me: false, mutedByHost: false, voiceRep: null });
  const req = [...joinRequests.values()].find((r) => r.waitingId === waitingId);
  if (req) req.status = 'admitted';
  return clone(m);
}

export async function denyParticipant(id, waitingId) {
  if (B.isReal(id)) return B.denyParticipant(id, waitingId);
  await wait(300);
  const m = find(id); requireManager(m);
  m.waiting = m.waiting.filter((x) => x.id !== waitingId);
  const req = [...joinRequests.values()].find((r) => r.waitingId === waitingId);
  if (req) req.status = 'denied';
  return clone(m);
}

const EMAIL = /^\S+@\S+\.\S+$/;
const USERNAME = /^@?[a-z0-9_.]{3,30}$/i;

export async function addParticipant(id, { handle, role }) {
  if (B.isReal(id)) return B.addParticipant(id, { handle, role });
  await wait(400);
  const m = find(id); requireManager(m);
  const h = handle.trim();
  if (!EMAIL.test(h) && !USERNAME.test(h)) throw new ApiError('Enter an email address or a SanketSetu username.');
  if (m.people.some((p) => p.email && p.email.toLowerCase() === h.toLowerCase())) throw new ApiError('That person is already in this meeting.', 409);
  const name = (h.includes('@') && !h.startsWith('@') ? h.split('@')[0] : h.replace(/^@/, '')).replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  m.people.push({ id: `p${Date.now()}`, name, role: role === 'moderator' ? 'moderator' : 'participant', mode: 'listening', email: EMAIL.test(h) ? h : '', me: false, mutedByHost: false, voiceRep: null, invited: true });
  return clone(m);
}

// Renaming changes the display name everywhere, including earlier transcript lines
export async function renameParticipant(id, pid, name) {
  if (B.isReal(id)) return B.renameParticipant(id, pid, name);
  await wait(300);
  const m = find(id);
  const p = m.people.find((x) => x.id === pid);
  if (!p) throw new ApiError('Participant not found.', 404);
  if (!p.me) requireManager(m);
  if (!name.trim()) throw new ApiError('Enter a name.');
  const old = p.name;
  p.name = name.trim();
  m.transcript.forEach((t) => { if (t.speaker === old) t.speaker = p.name; });
  return clone(m);
}

// Server rule: removing someone never deletes or re-attributes their earlier messages
export async function removeParticipant(id, pid) {
  if (B.isReal(id)) return B.removeParticipant(id, pid);
  await wait(350);
  const m = find(id); requireManager(m);
  const p = m.people.find((x) => x.id === pid);
  if (!p) throw new ApiError('Participant not found.', 404);
  if (p.role === 'host') throw new ApiError("You can't remove the host.", 409);
  m.people = m.people.filter((x) => x.id !== pid);
  m.people.forEach((x) => { if (x.voiceRep?.byId === pid) x.voiceRep = null; });
  return clone(m);
}

export async function setMutedByHost(id, pid, muted) {
  if (B.isReal(id)) return B.notYet();
  await wait(250);
  const m = find(id); requireManager(m);
  const p = m.people.find((x) => x.id === pid);
  if (p) p.mutedByHost = muted;
  return clone(m);
}

// Voice representation is consent-based: the host can only request it; the signer must accept.
export async function requestVoiceRep(id, pid, voiceId) {
  if (B.isReal(id)) return B.notYet();
  await wait(300);
  const m = find(id); requireManager(m);
  const p = m.people.find((x) => x.id === pid);
  if (!p) throw new ApiError('Participant not found.', 404);
  p.voiceRep = voiceId ? { byId: voiceId, status: 'pending' } : null;
  return clone(m);
}

export async function respondVoiceRep(id, pid, accept) {
  if (B.isReal(id)) return B.notYet();
  await wait(300);
  const m = find(id);
  const p = m.people.find((x) => x.id === pid);
  if (!p?.me) throw new ApiError('Only the participant themselves can answer this request.', 403);
  p.voiceRep = accept && p.voiceRep ? { ...p.voiceRep, status: 'accepted' } : null;
  return clone(m);
}

/* ---------- Joining and the waiting room (page 26) ---------- */

export async function requestJoin(code, name, { signedIn = false, mode } = {}) {
  await wait(300);
  requireOnline();
  const m = CONFIG.demo ? db.find((x) => x.code === code && x.status === 'live') : null;
  if (!m) return B.requestJoin(code, name, { mode });
  const isMember = signedIn && m.people.some((p) => p.me);
  if (!m.waitingRoom || isMember) return { status: 'admitted', room: clone(m) };
  const requestId = `r${Date.now()}`;
  const waitingId = `w${Date.now()}`;
  m.waiting.push({ id: waitingId, name, detail: 'via room code' });
  joinRequests.set(requestId, { id: requestId, waitingId, meetingId: m.id, status: 'waiting', at: Date.now() });
  return { status: 'waiting', requestId, room: { title: m.title, host: m.host, code: m.code } };
}

// Mock: the host admits the request after a few seconds unless it was already handled
export async function pollJoin(requestId) {
  if (B.isServerRequest(requestId)) return B.pollJoin(requestId);
  await wait(500);
  const r = joinRequests.get(requestId);
  if (!r) return { status: 'cancelled' };
  if (r.status === 'waiting' && Date.now() - r.at > 5000) {
    const m = find(r.meetingId);
    m.waiting = m.waiting.filter((x) => x.id !== r.waitingId);
    r.status = 'admitted';
  }
  return { status: r.status };
}

export async function cancelJoin(requestId) {
  if (B.isServerRequest(requestId)) return B.cancelJoin(requestId);
  await wait(200);
  const r = joinRequests.get(requestId);
  if (r) {
    const m = db.find((x) => x.id === r.meetingId);
    if (m) m.waiting = m.waiting.filter((x) => x.id !== r.waitingId);
    joinRequests.delete(requestId);
  }
  return true;
}

/* ---------- Transcript messages (pages 20, 23) ---------- */

// Server rule: the backend is the authority for transcript insertion. clientId makes the call idempotent,
// so a retry after a dropped connection can never create a duplicate message.
export async function postMessage(id, { text, source, speaker, clientId, autoAccepted = false, edited = false }) {
  if (B.isReal(id)) { requireOnline(); return B.postMessage(id, { text, source, clientId }); }
  await wait(220);
  requireOnline();
  const m = find(id);
  if (m.status !== 'live') throw new ApiError('This meeting has ended.', 409);
  if (clientId) {
    const existing = m.transcript.find((t) => t.clientId === clientId);
    if (existing) return clone(existing);
  }
  const msg = { id: `msg${Date.now()}${Math.random().toString(36).slice(2, 6)}`, clientId, speaker, time: clockNow(), source, text: text.trim(), edited, autoAccepted, removed: false, history: [] };
  if (m.recording !== false) { m.transcript.push(msg); bump(m); }
  return clone(msg);
}

export async function hasClientMessage(id, clientId) {
  if (B.isReal(id)) return B.hasClientMessage(id, clientId);
  await wait(120);
  const m = db.find((x) => x.id === id);
  return !!m?.transcript.some((t) => t.clientId === clientId);
}

// Edits keep the original message id and an audit entry; edited messages are not spoken again automatically
export async function editMessage(id, msgId, changes, by) {
  if (B.isReal(id)) { requireOnline(); return B.editMessage(id, msgId, changes); }
  await wait(250);
  requireOnline();
  const m = find(id);
  const t = m.transcript.find((x) => x.id === msgId);
  if (!t || t.removed) throw new ApiError('That message no longer exists.', 404);
  const own = t.speaker === by;
  if (!own && !canManage(m)) throw new ApiError("You can only edit your own messages.", 403);
  if (changes.text !== undefined) {
    const text = changes.text.trim();
    if (!text) throw new ApiError('A message cannot be empty. Delete it instead.');
    if (text !== t.text) { t.history.push({ at: now(), by, action: 'edit', from: t.text, to: text }); t.text = text; t.edited = true; }
  }
  if (changes.speaker !== undefined && changes.speaker !== t.speaker) {
    if (!canManage(m)) throw new ApiError('Only the host or a moderator can change who said something.', 403);
    t.history.push({ at: now(), by, action: 'speaker', from: t.speaker, to: changes.speaker });
    t.speaker = changes.speaker;
  }
  bump(m);
  return clone(t);
}

// Deletion leaves a "message removed" placeholder and an audit entry; the content is excluded from summaries and AI
export async function deleteMessage(id, msgId, by) {
  if (B.isReal(id)) { requireOnline(); return B.deleteMessage(id, msgId); }
  await wait(250);
  requireOnline();
  const m = find(id);
  const t = m.transcript.find((x) => x.id === msgId);
  if (!t || t.removed) throw new ApiError('That message no longer exists.', 404);
  if (t.speaker !== by && !canManage(m)) throw new ApiError("You can only delete your own messages.", 403);
  t.history.push({ at: now(), by, action: 'remove', from: t.text });
  t.removed = true;
  t.text = '';
  bump(m);
  return clone(t);
}

/* ---------- Sign words to a sentence ---------- */

// Mock of POST /meetings/{id}/messages/compose. The real service returns 1–3 candidates from the LLM.
const PHRASES = [
  [['Namaste'], 'Namaste, everyone.'],
  [['I or Me', 'Tomorrow', 'Hospital', 'Go'], 'I will go to the hospital tomorrow.'],
  [['Mother', 'Sick', 'Today'], 'My mother is sick today.'],
  [['Where', 'Doctor'], 'Where is the doctor?'],
  [['We', 'Monday', 'Read'], 'We read on Monday.'],
  [['You', 'Come', 'Sunday'], 'Will you come on Sunday?'],
  [['Help', 'Water'], 'Help, water please.'],
];
const label = (w) => (w === 'I or Me' ? 'I' : w);
export async function composeSentence(id, words) {
  if (B.isReal(id)) return B.composeSentence(id, words);
  await wait(500);
  const hit = PHRASES.find(([ws]) => ws.length === words.length && ws.every((w, i) => w === words[i]));
  if (hit) return { candidates: [hit[1]], unclear: false, fallback: false };
  const joined = words.map(label).join(' ').toLowerCase();
  return { candidates: [`${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`], unclear: true, fallback: false };
}

/* ---------- Summaries (page 24) ---------- */

const SUMMARY_RULES = {
  short: (t) => t.slice(0, 2).map((x) => x.text).join(' '),
  detailed: (t) => t.map((x) => `${x.speaker}: ${x.text}`).join('\n'),
  keypoints: (t) => t.map((x) => `• ${x.text}`).join('\n'),
  decisions: (t) => t.filter((x) => /agree|will|decid|add/i.test(x.text)).map((x) => `• ${x.text}`).join('\n') || 'No decisions were found in this transcript.',
};
const DUE = /\b(today|tomorrow|tonight|next week|next \w+day|by \w+day|monday|tuesday|wednesday|thursday|friday|saturday|sunday|end of this month)\b/i;

function actionItems(m, lines) {
  const firstNames = m.people.map((p) => p.name).concat(lines.map((l) => l.speaker));
  return lines.filter((x) => /please|\bwill\b|\bby\b|\bcan\b|i'll/i.test(x.text)).map((x) => {
    const addressed = firstNames.find((n) => new RegExp(`\\b${n.split(' ')[0]}\\b,`, 'i').test(x.text));
    const due = x.text.match(DUE)?.[0].replace(/^by /i, '');
    const task = x.text.replace(/^(agreed\.\s*)?(\w+,\s*)?(please\s*)?/i, '').replace(/^\w/, (c) => c.toUpperCase());
    return { id: x.id, task, person: addressed || x.speaker, due: due ? due.charAt(0).toUpperCase() + due.slice(1) : null, sourceId: x.id, time: x.time };
  });
}

// Mock of POST /meetings/{id}/summaries {type}. onStep reports progress; signal cancels.
export async function generateSummary(id, type, { signal, onStep, by } = {}) {
  if (B.isReal(id)) { requireOnline(); return B.generateSummary(id, type, { signal, onStep, by }); }
  const m = find(id);
  if (!m.recording) throw new ApiError('Transcript recording was off, so there is nothing to summarise.');
  const lines = valid(m);
  if (!lines.length) throw new ApiError('This meeting has no accepted sentences.');
  const steps = ['collect', 'group', 'write'];
  for (let i = 0; i < steps.length; i++) {
    onStep?.(i);
    await wait(800);
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  }
  requireOnline();
  const base = { type, generatedAt: now(), by: by || 'You', version: m.transcriptVersion || 0, sentences: lines.length, speakers: new Set(lines.map((l) => l.speaker)).size, aiGenerated: true };
  const result = type === 'actions' ? { ...base, items: actionItems(m, lines) } : { ...base, text: SUMMARY_RULES[type](lines) };
  m.summary = { ...m.summary, [type]: result };
  return clone(result);
}

/* ---------- AI assistant (page 25) ---------- */

const STOP = new Set('the and was what who did does when where how about any for that this with have has are is of to in on at a an do we they he she it you i me my our said say tell'.split(' '));
const words = (s) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));

// Server rule: published public meeting → open to everyone; private or unpublished → signed-in participants only.
export async function askAI(id, question, { signedIn = false } = {}) {
  if (B.isReal(id)) { requireOnline(); return B.askAI(id, question); }
  await wait(900);
  requireOnline();
  const m = find(id);
  if (!m.published) {
    if (!signedIn) throw new ApiError('Sign in to ask about this meeting.', 401);
    if (!m.myRole) throw new ApiError("You don't have access to this meeting's assistant.", 403);
  }
  // Mock intents for the suggested questions; the real service retrieves chunks and answers with an LLM
  const INTENTS = [
    [/action item|to-?do|task|who (has|will|is)/i, /please|\bwill\b|i'll|\bcan\b/i],
    [/deadline|due|when/i, DUE],
    [/decid|decision|agree/i, /agree|\bwill\b|decid/i],
  ];
  const intent = INTENTS.find(([q]) => q.test(question));
  if (intent) {
    const hits = valid(m).filter((t) => intent[1].test(t.text)).slice(0, 4);
    if (hits.length) {
      const sources = hits.map((s) => ({ id: s.id, speaker: s.speaker, time: s.time, source: s.source, text: s.text }));
      return { kind: 'answer', answer: sources.map((s, i) => `${s.speaker}: “${s.text}” [${i + 1}]`).join(' '), sources, related: [] };
    }
  }
  const qw = new Set(words(question));
  const scored = valid(m)
    .map((t) => ({ t, score: words(`${t.text} ${t.speaker}`).filter((w) => qw.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const strong = scored.filter((x) => x.score >= Math.min(2, qw.size));
  if (!strong.length) {
    return {
      kind: 'insufficient',
      answer: "The transcript doesn't say. I'd rather not guess.",
      sources: [],
      related: scored.slice(0, 2).map(({ t }) => ({ id: t.id, label: t.text.split(' ').slice(0, 4).join(' '), time: t.time })),
    };
  }
  const sources = strong.slice(0, 3).map((x) => x.t).sort((a, b) => a.time.localeCompare(b.time))
    .map((s) => ({ id: s.id, speaker: s.speaker, time: s.time, source: s.source, text: s.text }));
  return { kind: 'answer', answer: sources.map((s, i) => `${s.text} [${i + 1}]`).join(' '), sources, related: [] };
}

const CONV_KEY = 'skt.conversations';
const readConvs = () => { try { return JSON.parse(localStorage.getItem(CONV_KEY)) || []; } catch { return []; } };
const writeConvs = (list) => { try { localStorage.setItem(CONV_KEY, JSON.stringify(list.slice(0, 30))); } catch { /* ignore */ } };

export async function listConversations() { await wait(150); return readConvs(); }
export async function saveConversation(conv) {
  const list = readConvs().filter((c) => c.id !== conv.id);
  writeConvs([{ ...conv, updatedAt: now() }, ...list]);
  return conv;
}
export async function deleteConversation(convId) { writeConvs(readConvs().filter((c) => c.id !== convId)); return true; }

/* ---------- Notifications (page 17) ---------- */

export async function listNotifications() { await wait(400); return clone(notifications); }
export async function markNotificationRead(nid) { notifications = notifications.map((n) => (n.id === nid ? { ...n, read: true } : n)); return true; }
export async function markAllNotificationsRead() { await wait(200); notifications = notifications.map((n) => ({ ...n, read: true })); return true; }

// Accepting adds the user to the participant list. It does not enter the live room; joining is a separate action.
export async function respondInvitation(nid, accept) {
  await wait(350);
  requireOnline();
  const n = notifications.find((x) => x.id === nid);
  if (!n || n.kind !== 'invite') throw new ApiError('That invitation is no longer available.', 404);
  if (!accept) { notifications = notifications.filter((x) => x.id !== nid); return null; }
  n.status = 'accepted';
  n.read = true;
  const m = db.find((x) => x.id === n.meetingId);
  if (m && !m.people.some((p) => p.me)) m.people.push({ id: `p${Date.now()}`, name: 'Anita Shrestha', role: 'participant', mode: 'sign', email: 'anita@example.com', me: true, mutedByHost: false, voiceRep: null });
  if (m && !m.myRole) m.myRole = 'participant';
  return clone(n);
}

export async function restoreNotification(n) { notifications = [n, ...notifications.filter((x) => x.id !== n.id)]; return true; }
