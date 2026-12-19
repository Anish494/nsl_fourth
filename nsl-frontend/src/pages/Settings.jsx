import { useEffect, useState } from 'react';
import { Modal, Toggle } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { listVoices, speak, ttsSupported } from '../services/speech.js';

const Section = ({ title, children }) => <section className="card stack"><h2>{title}</h2>{children}</section>;

export default function Settings() {
  const { settings: s, update } = useSettings();
  const { signOut } = useAuth();
  const [voices, setVoices] = useState(listVoices());
  const [del, setDel] = useState(false);
  useEffect(() => { if (!ttsSupported()) return undefined; const h = () => setVoices(listVoices()); window.speechSynthesis.addEventListener('voiceschanged', h); return () => window.speechSynthesis.removeEventListener('voiceschanged', h); }, []);
  const sorted = [...voices].sort((a, b) => (b.lang.startsWith('ne') ? 1 : 0) - (a.lang.startsWith('ne') ? 1 : 0));
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <h1>Settings</h1>
      <Section title="Sentence review">
        <div><label htmlFor="cd">Auto-accept countdown</label>
          <select id="cd" value={s.countdown ?? 'default'} onChange={(e) => update({ countdown: e.target.value === 'default' ? null : Number(e.target.value) })}>
            <option value="default">Use the meeting's setting</option>{[3, 5, 8, 10].map((n) => <option key={n} value={n}>{n} seconds</option>)}<option value={0}>Manual accept only</option></select>
          <p className="hint">Your choice applies to your own sentences and takes priority over the meeting. Editing always pauses the timer.</p></div>
      </Section>
      <Section title="Text to speech">
        <Toggle label="Speak accepted sentences" checked={s.tts} onChange={(v) => update({ tts: v })} />
        <div><label htmlFor="vc">Voice</label><select id="vc" value={s.voice} onChange={(e) => update({ voice: e.target.value })}><option value="">Automatic (Nepali if available)</option>{sorted.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}</select>
          {ttsSupported() && !voices.some((v) => v.lang.startsWith('ne')) && <p className="hint">No Nepali voice was found on this device. The default voice will be used.</p>}</div>
        <div className="grid g2">
          <div><label htmlFor="sp">Speed {s.rate.toFixed(1)}×</label><input id="sp" type="range" min="0.6" max="1.6" step="0.1" value={s.rate} onChange={(e) => update({ rate: Number(e.target.value) })} /></div>
          <div><label htmlFor="vl">Volume {Math.round(s.volume * 100)}%</label><input id="vl" type="range" min="0" max="1" step="0.05" value={s.volume} onChange={(e) => update({ volume: Number(e.target.value) })} /></div>
        </div>
        <div><button className="btn" onClick={() => speak('नमस्ते', { voiceName: s.voice, rate: s.rate, volume: s.volume })}><Icon name="volume" /> Play sample · <span lang="ne">नमस्ते</span></button></div>
      </Section>
      <Section title="Accessibility">
        <div><span className="label">Transcript text size</span><div className="chips">{[['md', 'A'], ['lg', 'A+'], ['xl', 'A++']].map(([k, l]) => <button key={k} className="chip" aria-pressed={s.textSize === k} onClick={() => update({ textSize: k })}>{l}</button>)}</div></div>
        <Toggle label="High contrast mode" checked={s.contrast} onChange={(v) => update({ contrast: v })} />
        <Toggle label="Reduce motion" checked={s.reduceMotion} onChange={(v) => update({ reduceMotion: v })} />
        <div><label htmlFor="ln">Interface language</label><select id="ln" value={s.language} onChange={(e) => update({ language: e.target.value })}><option value="en">English</option><option value="ne" disabled>नेपाली (coming soon)</option></select></div>
      </Section>
      <Section title="Privacy">
        <Toggle label="Allow transcripts to be published only with my consent" checked={s.consentPublish} onChange={(v) => update({ consentPublish: v })} />
        <div><button className="btn danger" onClick={() => setDel(true)}>Delete my account</button></div>
      </Section>
      <details className="card"><summary style={{ fontWeight: 600, cursor: 'pointer' }}>Advanced</summary>
        <div style={{ marginTop: '.8rem' }}><Toggle label="Show confidence score" hint="Shows how sure the model is about each sentence. Most people do not need this." checked={s.showConfidence} onChange={(v) => update({ showConfidence: v })} /></div></details>
      {del && <Modal title="Delete your account?" onClose={() => setDel(false)} actions={<><button className="btn" onClick={() => setDel(false)}>Cancel</button><button className="btn danger" onClick={signOut}>Delete account</button></>}><p>This removes your profile and settings. In this demo it only signs you out.</p></Modal>}
    </div>
  );
}
