// The backend meetings this browser created (with their moderator PIN) or joined.
// Until accounts exist this is what "my meetings" means, and the PIN is what makes you the host.
// Stored in localStorage, so it is per browser. Replace with the signed-in account once auth exists.
const KEY = 'skt.backend.meetings';

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (all) => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage full or blocked */ } };

export const credsFor = (id) => read()[id] || null;

// The PIN also lives in sessionStorage['pin:<id>'], which the live room's sign socket already reads
export const pinFor = (id) => credsFor(id)?.pin || sessionStorage.getItem(`pin:${id}`) || '';

export const myMeetingIds = () => Object.keys(read());

// Meetings this browser holds a PIN for, so they can be linked to the account after signing in
export const pinnedMeetings = () => Object.entries(read()).filter(([, c]) => c.pin).map(([id, c]) => ({ id: Number(id), pin: c.pin }));

// Merges, so joining your own meeting never drops its PIN
export function remember(id, data) {
  const all = read();
  all[id] = { ...all[id], ...data };
  write(all);
  if (data.pin) sessionStorage.setItem(`pin:${id}`, data.pin);
}

export function forget(id) {
  const all = read();
  delete all[id];
  write(all);
  sessionStorage.removeItem(`pin:${id}`);
}
