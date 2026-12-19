// Mock API. Every function is async so it can be swapped for real HTTP or Supabase calls without touching the UI.
import { MEETINGS } from './data.js';

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));
const db = clone(MEETINGS);
const hasSummary = (m) => Object.keys(m.summary || {}).length > 0;
const meta = (m) => ({ ...m, transcript: undefined, sentences: m.transcript.length, hasSummary: hasSummary(m) });

export const CODE_PATTERN = /^SKT-\d{4}$/;

export async function listMeetings({ visibility = 'all', query = '', days = 30 } = {}) {
  await wait();
  const q = query.trim().toLowerCase();
  const since = Date.now() - days * 86400000;
  return db
    .filter((m) => visibility === 'all' || (visibility === 'published' ? m.published : m.visibility === visibility))
    .filter((m) => !q || m.title.toLowerCase().includes(q) || m.transcript.some((t) => t.text.toLowerCase().includes(q)))
    .filter((m) => new Date(m.date).getTime() >= since || m.status === 'live')
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(meta);
}

export async function listPublic({ query = '', topic = 'all', sort = 'newest' } = {}) {
  await wait();
  const q = query.trim().toLowerCase();
  return db
    .filter((m) => m.published)
    .filter((m) => topic === 'all' || m.topic === topic)
    .filter((m) => !q || [m.title, m.description, ...m.transcript.map((t) => t.speaker + ' ' + t.text)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (sort === 'newest' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)))
    .map(meta);
}

export async function getMeeting(id) {
  await wait(150);
  const m = db.find((x) => x.id === id);
  return m ? clone(m) : null;
}

export async function findRoom(code) {
  await wait(200);
  const c = (code || '').trim().toUpperCase();
  const m = CODE_PATTERN.test(c) ? db.find((x) => x.code === c && x.status === 'live') : null;
  return m ? clone(m) : null;
}

// The room code is generated only after the meeting has been created
export async function createMeeting(form, host) {
  await wait(600);
  let code;
  do code = `SKT-${1000 + Math.floor(Math.random() * 9000)}`; while (db.some((m) => m.code === code));
  const m = {
    id: `m${Date.now()}`, code, title: form.title, description: form.description, visibility: form.visibility, published: false,
    status: 'live', host, participants: 1, date: new Date().toISOString().slice(0, 10), minutes: 0, recording: form.recording,
    countdown: form.countdown, tts: form.tts, topic: 'Community', summary: {}, transcript: [], invited: form.invites,
  };
  db.unshift(m);
  return clone(m);
}

export async function publishMeeting(id) {
  await wait(500);
  const m = db.find((x) => x.id === id);
  if (!m || m.visibility !== 'public') throw new Error('Only public meetings can be published.');
  m.published = true;
  return clone(m);
}

const SUMMARY_RULES = {
  short: (t) => t.slice(0, 2).map((x) => x.text).join(' '),
  detailed: (t) => t.map((x) => `${x.speaker}: ${x.text}`).join(' '),
  keypoints: (t) => t.map((x) => `• ${x.text}`).join('\n'),
  decisions: (t) => t.filter((x) => /agree|will|decid|add/i.test(x.text)).map((x) => `• ${x.text}`).join('\n') || 'No decisions were found in this transcript.',
  actions: (t) => t.filter((x) => /please|will|by |can /i.test(x.text)).map((x) => `• ${x.speaker}: ${x.text}`).join('\n') || 'No action items were found in this transcript.',
};

// Demo summariser. Replace with the real summarisation service.
export async function generateSummary(id, type) {
  await wait(1200);
  const m = db.find((x) => x.id === id);
  if (!m) throw new Error('Meeting not found.');
  if (!m.recording) throw new Error('Transcript recording was off, so there is nothing to summarise.');
  const text = SUMMARY_RULES[type](m.transcript);
  m.summary = { ...m.summary, [type]: text };
  return text;
}

const words = (s) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);

// Demo retrieval: keyword overlap. Replace with the RAG service; keep the {answer, sources} shape.
export async function askAI(id, question) {
  await wait(700);
  const m = db.find((x) => x.id === id);
  if (!m) throw new Error('Meeting not found.');
  const qw = new Set(words(question));
  const scored = m.transcript
    .map((t) => ({ t, score: words(t.text + ' ' + t.speaker).filter((w) => qw.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  if (!scored.length) return { answer: "I couldn't find that in this transcript.", sources: [] };
  const sources = scored.map((x) => x.t).sort((a, b) => a.time.localeCompare(b.time));
  return { answer: sources.map((s) => s.text).join(' '), sources };
}
