// Signed units -> one Nepali sentence, built on the server (POST /sentence/build, nsl-platform/app/sentence).
//
// A unit is one recognised clip, in signing order:
//   { id, kind: 'word' | 'letter', label, conf, top3: [{ label, conf }], accepted, t0, t1, text }
// or a marker added by the signer while fingerspelling:
//   { id, kind: 'join' }   the next letter joins the previous one with a halant (स + त -> स्त)
//   { id, kind: 'space' }  the next letter starts a new word
// or a fingerspelled word whose spelling the signer picked in the review:
//   { id, kind: 'spelled', text, conf }
//
// The call is stateless, so it also works for demo rooms when the backend is running. If the server
// can't be reached, the signed words are shown in signing order (the "direct" mode), marked as a fallback.
import { request } from './http.js';

export const DEFAULT_OPTIONS = { mode: 'rule', subject: 'auto', tense: 'auto', mood: 'auto' };

export const OPTION_CHOICES = {
  mode: [['rule', 'Sentence'], ['direct', 'Signed order']],
  subject: [['auto', 'As signed'], ['1sg', 'म'], ['1pl', 'हामी'], ['hon', 'तपाईं'], ['2', 'तिमी'], ['3f', 'उनी (she)'], ['3m', 'उनी (he)'], ['3sg', 'ऊ']],
  tense: [['auto', 'Auto'], ['present', 'Present'], ['past', 'Past'], ['future', 'Future']],
  mood: [['auto', 'Auto'], ['statement', 'Statement'], ['question', 'Question'], ['request', 'Request']],
};

// What the server needs from each unit (display fields stay on the client)
function forServer(u) {
  if (u.kind === 'join' || u.kind === 'space') return { id: u.id, kind: u.kind };
  if (u.kind === 'spelled') return { id: u.id, kind: 'spelled', text: u.text, conf: u.conf };
  return { id: u.id, label: u.label, conf: u.conf, top3: (u.top3 || []).map(({ label, conf }) => ({ label, conf })), accepted: u.accepted, t0: u.t0, t1: u.t1 };
}

function localFallback(units) {
  const words = units.filter((u) => u.kind !== 'join' && u.kind !== 'space' && u.conf >= 0.2).map((u) => u.text || u.label);
  const text = words.length ? `${words.join(' ')}।` : '';
  return {
    text, literal: text, mode: 'direct', fallback: true, tokens: [], dropped: 0, confidence: units.length ? Math.min(...units.filter((u) => u.conf != null).map((u) => u.conf)) * 0.85 : 0,
    notes: ["The sentence service couldn't be reached, so the signs are shown in signing order."],
  };
}

export async function buildSentence(units, options = DEFAULT_OPTIONS) {
  const body = { units: units.map(forServer), options: { ...DEFAULT_OPTIONS, ...options } };
  try {
    return await request('/sentence/build', { method: 'POST', body });
  } catch (err) {
    if (err.status && err.status !== 0) throw err;   // a real error from the server (for example 422)
    return localFallback(units);
  }
}
