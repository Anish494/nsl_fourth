// Backend (snake_case, see nsl-platform/app/schemas.py) -> the shapes the UI was built on (see services/data.js).
// Keep every mapping here, so pages never see backend shapes.

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localDateTime = (d) => `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Transcript lines show a clock time, as in the mock
export const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB') : '');

export const toLine = (msg) => ({
  id: msg.id,
  speaker: msg.speaker_name,
  speakerId: msg.speaker_id,
  time: clock(msg.created_at),
  at: msg.created_at,
  source: msg.source,
  text: msg.text,
  rawWords: msg.raw_words || null,
  clientId: msg.client_id,
  edited: msg.edited,
  removed: msg.removed,
  autoAccepted: false,
  history: [], // the backend does not keep an edit history yet
});

const toPerson = (p, myId, myName) => ({
  id: p.id,
  name: p.name,
  role: p.role,
  mode: p.mode,
  email: '',
  me: myId != null ? p.id === myId : !!myName && p.name === myName,
  mutedByHost: false,
  voiceRep: null,
});

export const toSummary = (s) => ({
  type: s.type,
  text: s.text,
  items: s.items?.map((i) => ({ id: i.id, task: i.task, person: i.person, due: i.due, sourceId: i.source_id, time: clock(i.source_created_at) })),
  generatedAt: s.generated_at,
  by: s.by,
  version: s.version,
  sentences: s.sentences,
  speakers: s.speakers,
  aiGenerated: true,
});

const summariesOf = (m) => Object.fromEntries(Object.entries(m.summaries || {}).map(([k, v]) => [k, toSummary(v)]));
const minutesOf = (m) => Math.max(0, Math.floor(((m.ended_at ? new Date(m.ended_at) : new Date()) - new Date(m.created_at)) / 60000));

// myRole: the server's answer for the signed-in account; otherwise the PIN makes you the host and having joined makes you a participant
export function toMeeting(m, messages, creds) {
  const created = new Date(m.created_at);
  const summary = summariesOf(m);
  return {
    id: m.id,
    real: true,
    code: m.code,
    title: m.title,
    description: m.description,
    host: m.host_name,
    topic: m.topic,
    visibility: m.visibility,
    status: m.status,
    published: m.published,
    publishedAt: m.published_at,
    myRole: m.my_role || (m.is_moderator ? 'host' : creds ? 'participant' : null),
    participants: m.participants.length,
    date: localDate(created),
    datetime: localDateTime(created),
    minutes: minutesOf(m),
    recording: m.recording,
    tts: m.tts,
    countdown: m.countdown,
    waitingRoom: m.waiting_room,
    currentSpeakerId: m.current_speaker_id,
    summary,
    hasSummary: Object.keys(summary).length > 0,
    transcriptVersion: m.transcript_version,
    sentences: m.message_count,
    people: m.participants.map((p) => toPerson(p, m.my_participant_id, creds?.name)),
    waiting: m.waiting.map((w) => ({ id: w.id, name: w.name, detail: w.detail })),
    transcript: messages ? messages.map(toLine) : undefined,
  };
}

// An entry of the public directory
export const toPublic = (p) => ({
  id: p.id,
  real: true,
  code: p.code,
  title: p.title,
  description: p.description,
  topic: p.topic,
  host: p.host_name,
  published: true,
  publishedAt: p.published_at,
  status: 'ended',
  date: localDate(new Date(p.created_at)),
  minutes: minutesOf(p),
  participants: p.participant_count,
  sentences: p.message_count,
  hasSummary: p.has_summary,
});

export const toAnswer = (a) => ({
  kind: a.kind,
  answer: a.answer,
  sources: a.sources.map((s) => ({ id: s.id, speaker: s.speaker, time: clock(s.created_at), source: s.source, text: s.text })),
  related: a.related.map((r) => ({ id: r.id, label: r.label, time: clock(r.created_at) })),
});

// Notifications: the page builds "<actor> <verb> <target>" (or "<verb> <target> <after>") from these fields
const SUMMARY_LABEL = { short: 'Short summary', detailed: 'Detailed summary', keypoints: 'Key points', decisions: 'Decisions', actions: 'Action items' };
export function toNotification(n) {
  const base = {
    id: n.id, kind: n.kind, actor: n.actor, target: n.meeting_title, meetingId: String(n.meeting_id),
    code: n.meeting_code, meetingStatus: n.meeting_status, at: n.created_at, read: n.read, status: n.status,
  };
  switch (n.kind) {
    case 'invite':
      return { ...base, type: 'invitations', verb: n.role === 'moderator' ? 'invited you as a moderator to' : 'invited you to', meta: n.meeting_status === 'live' ? 'Live now' : 'Ended' };
    case 'join':
      return { ...base, type: 'activity', verb: n.status === 'waiting' ? 'asked to join' : 'joined' };
    case 'published':
      return { ...base, type: 'updates', actor: '', verb: 'The transcript of', after: 'was published', meta: n.actor ? `by ${n.actor}` : '' };
    case 'summary':
      return { ...base, type: 'updates', verb: 'generated a summary of', meta: SUMMARY_LABEL[n.status] || '' };
    default:
      return { ...base, type: 'updates', verb: n.kind };
  }
}