// Browser speech helpers: text to speech for accepted sentences, and dictation for speaking users
export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function listVoices() {
  return ttsSupported() ? window.speechSynthesis.getVoices() : [];
}

export function speak(text, { voiceName = '', rate = 1, volume = 0.7 } = {}) {
  if (!ttsSupported() || !text) return;
  const u = new SpeechSynthesisUtterance(text);
  const voices = listVoices();
  const chosen = voices.find((v) => v.name === voiceName) || voices.find((v) => v.lang.toLowerCase().startsWith('ne'));
  if (chosen) { u.voice = chosen; u.lang = chosen.lang; } else u.lang = 'ne-NP';
  u.rate = rate;
  u.volume = volume;
  window.speechSynthesis.speak(u);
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
