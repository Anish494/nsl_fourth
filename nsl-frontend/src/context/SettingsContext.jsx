import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const Ctx = createContext(null);
const KEY = 'skt.settings';
const DEFAULTS = {
  countdown: null, // null means "use the meeting's countdown"; 0 means manual accept; otherwise seconds
  tts: true, voice: '', voiceLang: 'ne', rate: 1, volume: 0.7,
  textSize: 'md', contrast: false, reduceMotion: false, language: 'en',
  shortcuts: true, // single-key shortcuts (A, E, R) can be switched off for screen-reader and speech-input users
  showConfidence: false, consentPublish: true,
};
const load = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return DEFAULTS; } };

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage may be unavailable */ }
    const el = document.documentElement;
    el.dataset.size = settings.textSize;
    el.dataset.contrast = settings.contrast ? 'high' : 'normal';
    el.dataset.motion = settings.reduceMotion ? 'reduce' : 'normal';
  }, [settings]);

  const value = useMemo(() => ({ settings, update: (patch) => setSettings((s) => ({ ...s, ...patch })) }), [settings]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
// The signer's own setting wins; otherwise the meeting's countdown applies
export const effectiveCountdown = (settings, meeting) => settings.countdown ?? meeting?.countdown ?? 5;
