// Mock data used until the real backend is connected
const line = (id, speaker, time, source, text, extra = {}) => ({ id, speaker, time, source, text, edited: false, removed: false, history: [], ...extra });
const person = (id, name, role, mode, extra = {}) => ({ id, name, role, mode, email: '', me: false, mutedByHost: false, voiceRep: null, ...extra });
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

// The signed-in demo user is "Anita Shrestha" (me: true) in every meeting she belongs to.
// myRole is the current user's permission in that meeting: host | moderator | participant.
export const MEETINGS = [
  {
    id: 'live1', code: 'SKT-4821', title: 'Weekly Community Sync', description: 'Updates on workshops and venue plans.',
    visibility: 'private', published: false, status: 'live', host: 'Ramesh K.', myRole: 'moderator', participants: 5,
    date: '2026-12-18', datetime: '2026-12-18T10:00', minutes: 24, waitingRoom: true,
    recording: true, countdown: 5, tts: true, topic: 'Community', summary: {}, transcriptVersion: 4,
    people: [
      person('p1', 'Ramesh K.', 'host', 'speech'),
      person('p2', 'Sita P.', 'participant', 'sign', { voiceRep: { byId: 'p1', status: 'accepted' } }),
      person('p3', 'Anita Shrestha', 'moderator', 'sign', { me: true, email: 'anita@example.com' }),
      person('p4', 'Bikash T.', 'participant', 'typed'),
      person('p5', 'Maya G.', 'participant', 'listening', { mutedByHost: true }),
    ],
    waiting: [{ id: 'w1', name: 'Dipak Magar', detail: 'dipak@mail.com' }, { id: 'w2', name: 'Guest 2', detail: 'via link' }],
    transcript: [
      line('l1', 'Ramesh K.', '10:02:14', 'speech', "Welcome everyone. Let's start with the community center update."),
      line('l2', 'Sita P.', '10:02:41', 'sign', 'The new interpreter workshop starts next Sunday at ten.'),
      line('l3', 'Bikash T.', '10:03:05', 'typed', 'Can we get the venue in Patan? Parking is easier.'),
      line('l4', 'Sita P.', '10:03:38', 'sign', 'Patan works well. I will confirm with the venue today.', {
        edited: true, history: [{ at: ago(30), by: 'Sita P.', action: 'edit', from: 'Patan works well. I confirm venue today.', to: 'Patan works well. I will confirm with the venue today.' }],
      }),
    ],
  },
  {
    id: 'm1', code: 'SKT-3310', title: 'Budget Review Q2', description: 'Quarterly budget and training funds.',
    visibility: 'private', published: false, status: 'ended', host: 'Anita Shrestha', myRole: 'host', participants: 6,
    date: '2026-12-12', datetime: '2026-12-12T14:00', minutes: 58, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Community', transcriptVersion: 4,
    summary: { short: { type: 'short', text: 'The group agreed to add 40,000 rupees for interpreter training. Part of it comes from the community fund, and a revised proposal is due on Friday.', generatedAt: '2026-12-12T14:20:00', by: 'Anita Shrestha', version: 4, sentences: 4, speakers: 3 } },
    people: [
      person('q1', 'Anita Shrestha', 'host', 'sign', { me: true, email: 'anita@example.com' }),
      person('q2', 'Ramesh K.', 'moderator', 'speech'),
      person('q3', 'Sita P.', 'participant', 'sign'),
      person('q4', 'Bikash T.', 'participant', 'typed'),
    ],
    waiting: [],
    transcript: [
      line('b1', 'Ramesh K.', '00:00:12', 'speech', "Let's review the quarter's budget, starting with training."),
      line('b2', 'Sita P.', '00:01:03', 'sign', 'Interpreter training needs 40,000 rupees more.'),
      line('b3', 'Bikash T.', '00:01:40', 'typed', 'I can cover half from the community fund.'),
      line('b4', 'Ramesh K.', '00:02:22', 'speech', 'Agreed. Sita, please send the revised proposal by Friday.'),
    ],
  },
  {
    id: 'm2', code: 'SKT-2207', title: 'Health Camp Planning', description: 'Volunteer roles, sign-language support and venue plans for the Pokhara camp.',
    visibility: 'public', published: true, publishedAt: '2026-12-11T16:00:00', status: 'ended', host: 'Maya Gurung', myRole: 'participant', participants: 9,
    date: '2026-12-11', datetime: '2026-12-11T11:30', minutes: 72, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Health', transcriptVersion: 3,
    summary: { short: { type: 'short', text: 'The camp runs on 24 May in Pokhara with two NSL interpreters at registration. Volunteer recruitment begins next week.', generatedAt: '2026-12-11T15:00:00', by: 'Maya Gurung', version: 3, sentences: 3, speakers: 3 } },
    people: [person('h1', 'Maya G.', 'host', 'speech'), person('h2', 'Dr. Hari N.', 'participant', 'sign'), person('h3', 'Rina T.', 'participant', 'typed'), person('h4', 'Anita Shrestha', 'participant', 'sign', { me: true })],
    waiting: [],
    transcript: [
      line('h1', 'Maya G.', '00:00:20', 'speech', 'Welcome to planning for the Pokhara health camp.'),
      line('h2', 'Dr. Hari N.', '00:02:11', 'sign', 'We need two interpreters at the registration desk.'),
      line('h3', 'Rina T.', '00:03:45', 'typed', "I'll recruit volunteers from the college by next week."),
    ],
  },
  {
    id: 'm3', code: 'SKT-1902', title: 'NSL Teachers Forum', description: 'Curriculum standards and classroom practices for teaching Nepali Sign Language.',
    visibility: 'public', published: true, publishedAt: '2026-12-08T18:00:00', status: 'ended', host: 'Anita Shrestha', myRole: 'host', participants: 12,
    date: '2026-12-08', datetime: '2026-12-08T09:00', minutes: 54, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Education', summary: {}, transcriptVersion: 3,
    people: [person('t1', 'Anita Shrestha', 'host', 'sign', { me: true }), person('t2', 'Sunita R.', 'moderator', 'speech'), person('t3', 'Prem L.', 'participant', 'sign'), person('t4', 'Anju K.', 'participant', 'typed')],
    waiting: [],
    transcript: [
      line('t1', 'Sunita R.', '00:00:30', 'speech', 'Today we compare curriculum standards for teaching Nepali Sign Language.'),
      line('t2', 'Prem L.', '00:04:02', 'sign', 'Classrooms need a shared vocabulary list for every grade.'),
      line('t3', 'Anju K.', '00:06:18', 'typed', 'I can share the draft vocabulary list next Monday.'),
    ],
  },
  {
    id: 'm4', code: 'SKT-1455', title: 'Ward Accessibility Hearing', description: 'Residents discuss ramps, signage and interpreter access at ward offices.',
    visibility: 'public', published: true, publishedAt: '2026-12-02T17:00:00', status: 'ended', host: 'Ward Office', myRole: null, participants: 21,
    date: '2026-12-02', datetime: '2026-12-02T13:00', minutes: 100, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Community', transcriptVersion: 3,
    summary: { short: { type: 'short', text: 'Residents asked for ramps at the main entrance, clearer signage, and an interpreter at the help desk twice a week.', generatedAt: '2026-12-02T16:00:00', by: 'Ward Office', version: 3, sentences: 3, speakers: 2 } },
    people: [person('w1', 'Chairperson', 'host', 'speech'), person('w2', 'Dil B.', 'participant', 'sign')],
    waiting: [],
    transcript: [
      line('w1', 'Chairperson', '00:00:40', 'speech', 'This hearing is about ramps, signage and interpreter access at the ward office.'),
      line('w2', 'Dil B.', '00:05:12', 'sign', 'The main entrance has steps and no ramp.'),
      line('w3', 'Chairperson', '00:09:30', 'speech', 'We will add a ramp and place an interpreter at the help desk twice a week.'),
    ],
  },
  {
    id: 'm5', code: 'SKT-0981', title: 'School Admission Support', description: 'Helping families with admission forms.',
    visibility: 'private', published: false, status: 'ended', host: 'Anita Shrestha', myRole: 'host', participants: 4,
    date: '2026-12-09', datetime: '2026-12-09T15:00', minutes: 35, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Education', summary: {}, transcriptVersion: 3,
    people: [person('s1', 'Anita Shrestha', 'host', 'sign', { me: true }), person('s2', 'Mina G.', 'participant', 'speech')],
    waiting: [],
    transcript: [
      line('s1', 'Anita Shrestha', '00:00:15', 'sign', 'Families need help with the admission forms.'),
      line('s2', 'Mina G.', '00:01:20', 'speech', 'The deadline for forms is the end of this month.'),
      line('s3', 'Anita Shrestha', '00:02:05', 'sign', 'I will prepare a checklist for the families.'),
    ],
  },
  {
    id: 'm7', code: 'SKT-7712', title: 'Ward Volunteer Briefing', description: 'Public briefing for volunteers before the accessibility audit.',
    visibility: 'public', published: false, status: 'ended', host: 'Anita Shrestha', myRole: 'host', participants: 3,
    date: '2026-12-17', datetime: '2026-12-17T16:00', minutes: 22, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Community', summary: {}, transcriptVersion: 4,
    people: [person('k1', 'Anita Shrestha', 'host', 'sign', { me: true }), person('k2', 'Ramesh K.', 'participant', 'speech'), person('k3', 'Bikash T.', 'participant', 'typed')],
    waiting: [],
    transcript: [
      line('k1', 'Anita Shrestha', '00:00:20', 'sign', 'Thank you for volunteering for the ward accessibility audit.'),
      line('k2', 'Ramesh K.', '00:01:10', 'speech', 'We will check ramps, signage and the help desk on Saturday.'),
      line('k3', 'Bikash T.', '00:02:05', 'typed', 'I can bring measuring tape and the checklist.'),
      line('k4', 'Ramesh K.', '00:03:30', 'speech', 'Bikash, please send the checklist to everyone by Friday.'),
    ],
  },
  {
    id: 'm6', code: 'SKT-0420', title: 'Volunteer Onboarding', description: 'Short call that ended before anyone spoke.',
    visibility: 'private', published: false, status: 'ended', host: 'Anita Shrestha', myRole: 'host', participants: 2,
    date: '2026-12-15', datetime: '2026-12-15T09:00', minutes: 3, waitingRoom: false,
    recording: true, countdown: 5, tts: true, topic: 'Community', summary: {}, transcriptVersion: 0,
    people: [person('v1', 'Anita Shrestha', 'host', 'sign', { me: true }), person('v2', 'Kiran B.', 'participant', 'typed')],
    waiting: [], transcript: [],
  },
];

// Notifications (page 17). type drives the tab; kind drives the icon and the action.
export const NOTIFICATIONS = [
  { id: 'n1', type: 'invitations', kind: 'invite', actor: 'Ramesh K.', verb: 'invited you to', target: 'Weekly Community Sync', meetingId: 'live1', code: 'SKT-4821', meta: 'Today 10:00', at: ago(15), read: false, status: 'pending' },
  { id: 'n2', type: 'activity', kind: 'join', actor: 'Sita P.', verb: 'joined', target: 'NSL Teachers Forum', meetingId: 'm3', at: ago(60), read: false },
  { id: 'n3', type: 'activity', kind: 'hand', actor: 'Bikash T.', verb: 'raised a hand in', target: 'Budget Review Q2', meetingId: 'm1', at: ago(180), read: true },
  { id: 'n4', type: 'updates', kind: 'reschedule', actor: '', verb: 'was rescheduled to Sunday 11:30', target: 'Health Camp Planning', meetingId: 'm2', at: ago(60 * 26), read: false, targetFirst: true },
  { id: 'n5', type: 'updates', kind: 'published', actor: '', verb: 'Your transcript', target: 'NSL Teachers Forum', after: 'was published', meetingId: 'm3', at: ago(60 * 50), read: false },
  { id: 'n6', type: 'updates', kind: 'summary', actor: '', verb: 'Summary ready for', target: 'Budget Review Q2', meetingId: 'm1', at: ago(60 * 74), read: true },
];

export const FAQ = [
  { q: "Why isn't my sentence in the transcript yet?", a: 'Sentences stay private until you accept them or the countdown ends. Editing pauses the timer, and rejected sentences are never shared.' },
  { q: 'How do I get a summary?', a: 'Open a meeting from History, choose a summary type, and select Generate Summary. Summaries are never created automatically.' },
  { q: 'Who can use the AI assistant?', a: 'Anyone can ask questions about published public meetings. Private meetings need sign-in and access to that meeting.' },
  { q: 'Hand tracking keeps losing my hands', a: 'Keep both hands in the frame, face a light source, and use the Reframe button to centre your upper body.' },
  { q: 'What happens if transcript recording is off?', a: 'No transcript is stored, so there is no summary, no AI assistant, and nothing to publish for that meeting.' },
  { q: 'Can I turn off the single-key shortcuts?', a: 'Yes. In Settings → Accessibility, switch off keyboard shortcuts. A, E, R and Shift+R then stop working, so they never clash with a screen reader or speech input.' },
];
