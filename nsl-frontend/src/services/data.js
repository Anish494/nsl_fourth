// Mock data used until the real backend is connected
const line = (id, speaker, time, source, text, extra = {}) => ({ id, speaker, time, source, text, ...extra });

export const MEETINGS = [
  {
    id: 'live1', code: 'SKT-4821', title: 'Weekly Community Sync', description: 'Updates on workshops and venue plans.',
    visibility: 'private', published: false, status: 'live', host: 'Ramesh K.', participants: 5, date: '2026-12-18', minutes: 24,
    recording: true, countdown: 5, tts: true, topic: 'Community', summary: {},
    transcript: [
      line('l1', 'Ramesh K.', '10:02:14', 'speech', "Welcome everyone. Let's start with the community center update."),
      line('l2', 'Sita P.', '10:02:41', 'sign', 'The new interpreter workshop starts next Sunday at ten.'),
      line('l3', 'Bikash T.', '10:03:05', 'typed', 'Can we get the venue in Patan? Parking is easier.'),
      line('l4', 'Sita P.', '10:03:38', 'sign', 'Patan works well. I will confirm with the venue today.', { edited: true }),
    ],
  },
  {
    id: 'm1', code: 'SKT-3310', title: 'Budget Review Q2', description: 'Quarterly budget and training funds.',
    visibility: 'private', published: false, status: 'ended', host: 'Ramesh K.', participants: 6, date: '2026-12-12', minutes: 58,
    recording: true, countdown: 5, tts: true, topic: 'Community',
    summary: { short: 'The group agreed to add 40,000 rupees for interpreter training. Part of it comes from the community fund, and a revised proposal is due on Friday.' },
    transcript: [
      line('b1', 'Ramesh K.', '00:00:12', 'speech', "Let's review the quarter's budget, starting with training."),
      line('b2', 'Sita P.', '00:01:03', 'sign', 'Interpreter training needs 40,000 rupees more.'),
      line('b3', 'Bikash T.', '00:01:40', 'typed', 'I can cover half from the community fund.'),
      line('b4', 'Ramesh K.', '00:02:22', 'speech', 'Agreed. Sita, please send the revised proposal by Friday.'),
    ],
  },
  {
    id: 'm2', code: 'SKT-2207', title: 'Health Camp Planning', description: 'Volunteer roles, sign-language support and venue plans for the Pokhara camp.',
    visibility: 'public', published: true, status: 'ended', host: 'Maya Gurung', participants: 9, date: '2026-12-11', minutes: 72,
    recording: true, countdown: 5, tts: true, topic: 'Health',
    summary: { short: 'The camp runs on 24 May in Pokhara with two NSL interpreters at registration. Volunteer recruitment begins next week.' },
    transcript: [
      line('h1', 'Maya G.', '00:00:20', 'speech', 'Welcome to planning for the Pokhara health camp.'),
      line('h2', 'Dr. Hari N.', '00:02:11', 'sign', 'We need two interpreters at the registration desk.'),
      line('h3', 'Rina T.', '00:03:45', 'typed', "I'll recruit volunteers from the college by next week."),
    ],
  },
  {
    id: 'm3', code: 'SKT-1902', title: 'NSL Teachers Forum', description: 'Curriculum standards and classroom practices for teaching Nepali Sign Language.',
    visibility: 'public', published: true, status: 'ended', host: 'Sunita R.', participants: 12, date: '2026-12-08', minutes: 54,
    recording: true, countdown: 5, tts: true, topic: 'Education', summary: {},
    transcript: [
      line('t1', 'Sunita R.', '00:00:30', 'speech', 'Today we compare curriculum standards for teaching Nepali Sign Language.'),
      line('t2', 'Prem L.', '00:04:02', 'sign', 'Classrooms need a shared vocabulary list for every grade.'),
      line('t3', 'Anju K.', '00:06:18', 'typed', 'I can share the draft vocabulary list next Monday.'),
    ],
  },
  {
    id: 'm4', code: 'SKT-1455', title: 'Ward Accessibility Hearing', description: 'Residents discuss ramps, signage and interpreter access at ward offices.',
    visibility: 'public', published: true, status: 'ended', host: 'Ward Office', participants: 21, date: '2026-12-02', minutes: 100,
    recording: true, countdown: 5, tts: true, topic: 'Community',
    summary: { short: 'Residents asked for ramps at the main entrance, clearer signage, and an interpreter at the help desk twice a week.' },
    transcript: [
      line('w1', 'Chairperson', '00:00:40', 'speech', 'This hearing is about ramps, signage and interpreter access at the ward office.'),
      line('w2', 'Dil B.', '00:05:12', 'sign', 'The main entrance has steps and no ramp.'),
      line('w3', 'Chairperson', '00:09:30', 'speech', 'We will add a ramp and place an interpreter at the help desk twice a week.'),
    ],
  },
  {
    id: 'm5', code: 'SKT-0981', title: 'School Admission Support', description: 'Helping families with admission forms.',
    visibility: 'private', published: false, status: 'ended', host: 'Anita Shrestha', participants: 4, date: '2026-12-09', minutes: 35,
    recording: true, countdown: 5, tts: true, topic: 'Education', summary: {},
    transcript: [
      line('s1', 'Anita S.', '00:00:15', 'sign', 'Families need help with the admission forms.'),
      line('s2', 'Mina G.', '00:01:20', 'speech', 'The deadline for forms is the end of this month.'),
      line('s3', 'Anita S.', '00:02:05', 'sign', 'I will prepare a checklist for the families.'),
    ],
  },
];

export const FAQ = [
  { q: "Why isn't my sentence in the transcript yet?", a: 'Sentences stay private until you accept them or the countdown ends. Editing pauses the timer, and rejected sentences are never shared.' },
  { q: 'How do I get a summary?', a: 'Open a meeting from History, choose a summary type, and select Generate Summary. Summaries are never created automatically.' },
  { q: 'Who can use the AI assistant?', a: 'Anyone can ask questions about published public meetings. Private meetings need sign-in and access to that meeting.' },
  { q: 'Hand tracking keeps losing my hands', a: 'Keep both hands in the frame, face a light source, and use the Reframe button to centre your upper body.' },
  { q: 'What happens if transcript recording is off?', a: 'No transcript is stored, so there is no summary, no AI assistant, and nothing to publish for that meeting.' },
];
