import { useState } from 'react';
import Icon from './Icon.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { isEnglish, nepaliVoices, speak } from '../services/speech.js';

const mmss = (s) => `00:${String(Math.floor(s)).padStart(2, '0')}`;
const SAMPLE = { ne: 'नमस्ते, म सङ्केतसेतुबाट बोल्दैछु।', en: 'Hello, I am speaking from SanketSetu.' };

// Voice list grouped by language with a sample button. Shows only voices the device really has.
export function VoicePicker({ voices }) {
  const { settings: s, update } = useSettings();
  const { voices: ne, fallback } = nepaliVoices(voices);
  const en = voices.filter(isEnglish).slice(0, 6);
  const options = [...ne.map((v) => ['ne', v]), ...en.map((v) => ['en', v])];
  const selected = s.voice || (options.find(([l]) => l === s.voiceLang)?.[1].name ?? '');
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="label">Language & voice</legend>
      {fallback && ne.length > 0 && <p className="notice warn small">No Nepali voice was found on this device. Nepali text will be read by a Hindi voice, so some words may sound slightly off.</p>}
      {fallback && ne.length === 0 && voices.length > 0 && <p className="notice warn small">No Nepali voice was found on this device. Nepali text can't be spoken here; English voices are listed instead.</p>}
      {voices.length === 0 && <p className="small muted">This browser has no voices available.</p>}
      {voices.length > 0 && options.length === 0 && <p className="small muted">This browser has no Nepali, Hindi or English voices.</p>}
      {options.map(([lang, v]) => (
        <label key={v.name} className="voice-opt">
          <input type="radio" name="voice" checked={selected === v.name} onChange={() => update({ voice: v.name, voiceLang: lang })} />
          <span className="grow"><strong lang={lang}>{lang === 'ne' ? 'नेपाली' : 'English'}</strong>{lang === 'ne' && fallback && ' (Hindi voice reading Nepali)'} · {v.name}<span className="small muted" style={{ display: 'block' }}>{v.lang}{v.localService ? ' · on this device' : ' · online voice'}</span></span>
          <button type="button" className="link-btn small" onClick={(e) => { e.preventDefault(); speak(SAMPLE[lang], { voiceName: v.name, lang, rate: s.rate, volume: s.volume }); }} aria-label={`Play a sample of ${v.name}`}><Icon name="play" size={12} /> Sample</button>
        </label>
      ))}
      <div className="grid g2" style={{ marginTop: '.4rem' }}>
        <div><label htmlFor="vp-sp">Speed {s.rate.toFixed(1)}×</label><input id="vp-sp" type="range" min="0.6" max="1.6" step="0.1" value={s.rate} onChange={(e) => update({ rate: Number(e.target.value) })} /></div>
        <div><label htmlFor="vp-vl">Volume {Math.round(s.volume * 100)}%</label><input id="vp-vl" type="range" min="0" max="1" step="0.05" value={s.volume} onChange={(e) => update({ volume: Number(e.target.value) })} /></div>
      </div>
    </fieldset>
  );
}

// Voice output states (page 22): speaking, muted, paused with a queue, replaying, unavailable
export default function VoicePanel({ v, hostDisabled, lastMessage }) {
  const { settings, update } = useSettings();
  const [open, setOpen] = useState(false);

  const bar = (() => {
    if (hostDisabled) return <div className="voice-bar"><Icon name="volumeOff" /><span className="grow">The host turned text-to-speech off for this meeting. Sentences still appear as text.</span></div>;
    switch (v.status) {
      case 'unsupported': return <div className="voice-bar unavailable"><Icon name="alert" /><span className="grow">This browser can't speak. Text is unaffected.</span></div>;
      case 'unavailable': return (
        <div className="voice-bar unavailable" role="alert">
          <Icon name="alert" />
          <span className="grow"><strong>{settings.voiceLang === 'ne' ? 'Nepali voice unavailable.' : 'Voice unavailable.'}</strong> Your device can't speak this right now. Text is unaffected.</span>
          {settings.voiceLang === 'ne' && <button className="btn outline-danger sm" onClick={() => { update({ voiceLang: 'en', voice: '' }); v.retry(); }}>Use English voice</button>}
          <button className="btn sm" onClick={v.retry}>Retry</button>
        </div>
      );
      case 'speaking': return (
        <div className="voice-bar speaking">
          <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>
          <span className="grow"><strong>Speaking:</strong> <span lang="ne">“{v.current.text}”</span>{v.queued > 0 && <span className="small muted"> · {v.queued} waiting</span>}</span>
          <button className="btn sm" onClick={v.pause}><Icon name="pause" size={14} /> Pause</button>
          <button className="btn sm" onClick={v.skip}><Icon name="skip" size={14} /> Skip</button>
        </div>
      );
      case 'replaying': return (
        <div className="voice-bar">
          <Icon name="replay" />
          <span className="grow">Replaying last sentence · {mmss(v.elapsed)} / {mmss(v.estimate)}</span>
          <span className="progress" aria-hidden="true"><i style={{ width: `${(v.elapsed / (v.estimate || 1)) * 100}%` }} /></span>
          <button className="btn sm" onClick={v.stopReplay}><Icon name="stop" size={14} /> Stop</button>
        </div>
      );
      case 'paused': return (
        <div className="voice-bar paused">
          <Icon name="pause" />
          <span className="grow">Paused. {v.queued ? `${v.queued} sentence${v.queued > 1 ? 's are' : ' is'} waiting to be spoken.` : 'New accepted sentences will wait here.'}</span>
          <button className="btn teal sm" onClick={v.resume}><Icon name="play" size={14} /> Resume</button>
          {v.queued > 0 && <button className="btn sm" onClick={v.clearQueue}>Clear queue</button>}
        </div>
      );
      case 'muted': return (
        <div className="voice-bar">
          <Icon name="volumeOff" />
          <span className="grow">Speech is muted. New sentences still appear as text.</span>
          <button className="btn primary sm" onClick={() => update({ tts: true })}>Unmute</button>
        </div>
      );
      default: return (
        <div className="voice-bar">
          <Icon name="volume" />
          <span className="grow small muted">Accepted sentences are spoken aloud. Pending or rejected sentences never are.</span>
          <button className="btn ghost sm" onClick={() => update({ tts: false })} aria-label="Mute speech"><Icon name="volumeOff" size={16} /></button>
        </div>
      );
    }
  })();

  return (
    <section className="card stack" aria-label="Voice output">
      <div aria-live="polite">{bar}</div>
      <div className="row spread">
        <button className="btn ghost sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} /> Voice, speed and volume</button>
        <button className="btn primary sm" disabled={!lastMessage || hostDisabled || v.status === 'unsupported'} onClick={() => v.replay(lastMessage)}>
          <Icon name="replay" size={14} /> Replay last <span className="kbd" aria-hidden="true" style={{ color: 'var(--ink)' }}>Shift+R</span>
        </button>
      </div>
      {open && <VoicePicker voices={v.voices} />}
    </section>
  );
}
