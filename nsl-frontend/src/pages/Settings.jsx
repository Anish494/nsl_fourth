import { useEffect, useState } from 'react';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { Toggle } from '../components/ui.jsx';
import { VoicePicker } from '../components/VoicePanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { LANGUAGES } from '../i18n/index.jsx';
import { listVoices, ttsSupported } from '../services/speech.js';

const Section = ({ title, children }) => <section className="card stack"><h2>{title}</h2>{children}</section>;

export default function Settings() {
  const { settings: s, update } = useSettings();
  const { signOut } = useAuth();
  const { toast } = useToast();
  const [voices, setVoices] = useState(listVoices());
  const [del, setDel] = useState(false);
  useEffect(() => {
    if (!ttsSupported()) return undefined;
    const h = () => setVoices(listVoices());
    window.speechSynthesis.addEventListener('voiceschanged', h);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', h);
  }, []);
  // Settings save instantly; confirm each change so it's clear nothing else is needed
  const change = (patch) => { update(patch); toast({ message: 'Settings saved', duration: 1800 }); };

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <h1>Settings</h1>
      <Section title="Sentence review">
        <div><label htmlFor="cd">Auto-accept countdown</label>
          <select id="cd" value={s.countdown ?? 'default'} onChange={(e) => change({ countdown: e.target.value === 'default' ? null : Number(e.target.value) })}>
            <option value="default">Use the meeting's setting</option>{[3, 5, 8, 10].map((n) => <option key={n} value={n}>{n} seconds</option>)}<option value={0}>Manual accept only</option></select>
          <p className="hint">Your choice applies to your own sentences and takes priority over the meeting. Editing always pauses the timer.</p></div>
      </Section>
      <Section title="Text to speech">
        <Toggle label="Speak accepted sentences" hint="Only accepted sentences are spoken. Pending and rejected sentences never are." checked={s.tts} onChange={(v) => change({ tts: v })} />
        {ttsSupported() ? <VoicePicker voices={voices} /> : <p className="notice warn small">This browser can't speak. Text communication works normally.</p>}
      </Section>
      <Section title="Accessibility">
        <div><span className="label">Transcript text size</span><div className="chips">{[['md', 'A'], ['lg', 'A+'], ['xl', 'A++']].map(([k, l]) => <button key={k} className="chip" aria-pressed={s.textSize === k} aria-label={`Text size ${l}`} onClick={() => change({ textSize: k })}>{l}</button>)}</div></div>
        <Toggle label="High contrast mode" checked={s.contrast} onChange={(v) => change({ contrast: v })} />
        <Toggle label="Reduce motion" checked={s.reduceMotion} onChange={(v) => change({ reduceMotion: v })} />
        <Toggle label="Keyboard shortcuts in the live room" hint="A accepts, E edits, R rejects, Shift+R replays. Turn this off if you use a screen reader or speech input." checked={s.shortcuts} onChange={(v) => change({ shortcuts: v })} />
        <div><label htmlFor="ln">Interface language</label><select id="ln" value={s.language} onChange={(e) => change({ language: e.target.value })}>{LANGUAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <p className="hint">Navigation, the live room and sentence review are translated. Other pages are in English for now.</p></div>
      </Section>
      <Section title="Privacy">
        <Toggle label="Allow transcripts to be published only with my consent" checked={s.consentPublish} onChange={(v) => change({ consentPublish: v })} />
        <div><button className="btn danger" onClick={() => setDel(true)}>Delete my account</button></div>
      </Section>
      <details className="card"><summary style={{ fontWeight: 600, cursor: 'pointer' }}>Advanced</summary>
        <div style={{ marginTop: '.8rem' }}><Toggle label="Show confidence score" hint="Shows the model's estimate for each sentence. It is not proof that a sentence is right." checked={s.showConfidence} onChange={(v) => change({ showConfidence: v })} /></div></details>
      {del && (
        <ConfirmDialog title="Delete your account?" danger confirmLabel="Delete account" confirmWord="DELETE" onCancel={() => setDel(false)} onConfirm={signOut}>
          <p>This removes your profile and settings. Your earlier messages stay in meeting transcripts. In this demo it only signs you out.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
