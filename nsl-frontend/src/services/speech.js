// Browser speech helpers: text to speech for accepted sentences, and dictation for speaking users.
// Real Nepali voices depend on the device and browser; always test on the target devices.
export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function listVoices() {
  return ttsSupported() ? window.speechSynthesis.getVoices() : [];
}

// Browsers (Chrome especially) fill the voice list a moment after the page loads, and 'voiceschanged'
// can be missed. Calls onChange with the list now, on every change, and polls briefly until it is non-empty.
export function watchVoices(onChange) {
  if (!ttsSupported()) return () => {};
  const h = () => onChange(listVoices());
  window.speechSynthesis.addEventListener('voiceschanged', h);
  let tries = 0;
  const poll = setInterval(() => {
    const list = listVoices();
    if (list.length || ++tries > 20) { clearInterval(poll); onChange(list); }
  }, 250);
  h();
  return () => { clearInterval(poll); window.speechSynthesis.removeEventListener('voiceschanged', h); };
}

export const isNepali = (v) => v.lang.toLowerCase().startsWith('ne');
export const isEnglish = (v) => v.lang.toLowerCase().startsWith('en');
export const isHindi = (v) => v.lang.toLowerCase().startsWith('hi');

// Voices that can read Nepali: real Nepali voices, otherwise Hindi voices (same Devanagari script, close but imperfect pronunciation)
export function nepaliVoices(voices) {
  const ne = voices.filter(isNepali);
  return ne.length ? { voices: ne, fallback: false } : { voices: voices.filter(isHindi), fallback: true };
}

// Picks the chosen voice by name, otherwise the first voice that can read the wanted language. Returns null if none fits.
export function pickVoice(voices, { voiceName = '', lang = 'ne' } = {}) {
  const named = voiceName && voices.find((v) => v.name === voiceName);
  if (named) return named;
  return (lang === 'ne' ? nepaliVoices(voices).voices[0] : voices.find(isEnglish)) || null;
}

export function makeUtterance(text, { voice, lang = 'ne', rate = 1, volume = 0.7 } = {}) {
  const u = new SpeechSynthesisUtterance(text);
  if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = lang === 'ne' ? 'ne-NP' : 'en-US';
  u.rate = rate;
  u.volume = volume;
  return u;
}

// One-off speech (samples in Settings). Live-room speech goes through useVoiceQueue.
export function speak(text, { voiceName = '', lang = 'ne', rate = 1, volume = 0.7 } = {}) {
  if (!ttsSupported() || !text) return;
  const voice = pickVoice(listVoices(), { voiceName, lang });
  window.speechSynthesis.speak(makeUtterance(text, { voice, lang, rate, volume }));
}

export const stopSpeaking = () => ttsSupported() && window.speechSynthesis.cancel();

export function startDictation({ lang = 'ne-NP', onText, onError }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.lang = lang;
  r.continuous = true;
  r.interimResults = false;
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim());
  };
  r.onerror = (e) => onError && onError(e.error);
  r.start();
  return { stop: () => r.stop() };
}
