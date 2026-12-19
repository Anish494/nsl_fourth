import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

const FEATURES = [
  ['hand', 'NSL recognition', 'Live hand tracking with clear feedback while you sign.'],
  ['shield', 'Sentence review', 'You see each sentence privately first. It is accepted automatically unless you edit or reject it.'],
  ['volume', 'Text to speech', 'Accepted sentences are spoken aloud in a Nepali voice you choose.'],
  ['ai', 'On-demand summaries', 'Generated only when you ask. Never automatic.'],
];
const STEPS = [['Sign', 'Camera reads your NSL.'], ['Review', 'Countdown, edit or reject.'], ['Share', 'Transcript plus speech.'], ['Revisit', 'Ask the AI, summarise on demand.']];

export default function Landing() {
  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <span className="badge teal">Nepali Sign Language · AI-assisted</span>
          <h1 style={{ marginTop: '.8rem' }}>One meeting. Every voice, signed or spoken.</h1>
          <p lang="ne" style={{ fontWeight: 600 }}>बहिरा र सुन्ने मानिसबीच संवादको पुल</p>
          <p className="muted" style={{ fontSize: '1.05rem' }}>SanketSetu turns NSL into reviewed text and speech in real time, so Deaf and hearing people can meet on equal footing, with a transcript everyone can trust.</p>
          <div className="row" style={{ margin: '1rem 0' }}>
            <Link className="btn primary" to="/meetings/new"><Icon name="video" /> Start a meeting</Link>
            <Link className="btn" to="/public">Browse public meetings</Link>
          </div>
          <p className="small muted">Keyboard friendly · High contrast and text size options · No audio-only cues</p>
        </div>
        <div className="card" aria-hidden="true">
          <div className="cam" style={{ aspectRatio: '16/10' }}><span className="badge teal" style={{ position: 'absolute', top: 8, left: 8 }}>NSL detected</span>Camera preview</div>
          <div className="review" style={{ margin: '.8rem 0' }}><span className="small" style={{ color: 'var(--brand)', fontWeight: 600 }}>Private review · accepting in 3s</span><div style={{ fontSize: '1.05rem' }}>I agree with the new schedule.</div></div>
          <div className="small"><strong>Sita P.</strong> <span className="time">10:03</span> <span className="badge teal">Sign</span><br />The workshop starts next Sunday.</div>
        </div>
      </section>
      <section id="features" style={{ padding: '2rem 0' }}>
        <h2 style={{ textAlign: 'center' }}>Built around trust and clarity</h2>
        <div className="grid g4">{FEATURES.map(([i, t, d]) => <div className="card" key={t}><span style={{ color: 'var(--brand)' }}><Icon name={i} size={24} /></span><h3 style={{ marginTop: '.5rem' }}>{t}</h3><p className="muted small">{d}</p></div>)}</div>
      </section>
      <section id="how" style={{ padding: '2rem 0' }}>
        <h2 style={{ textAlign: 'center' }}>How a sentence travels</h2>
        <div className="grid g4">{STEPS.map(([t, d], i) => <div className="card step" key={t}><div className="n">{i + 1}</div><strong>{t}</strong><p className="muted small">{d}</p></div>)}</div>
      </section>
      <section className="card row spread" style={{ background: 'var(--brand)', color: '#fff', padding: '1.6rem' }}>
        <div><h2 style={{ marginBottom: 0 }}>Ready to bridge the conversation?</h2><span>Create a free account in under a minute.</span></div>
        <Link className="btn" to="/signup">Create account</Link>
      </section>
    </div>
  );
}
