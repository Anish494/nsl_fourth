import Icon from '../components/Icon.jsx';

const VALUES = [
  ['shield', 'Signers stay in control', 'Recognised sentences stay private until the review ends. Signers can edit or reject any sentence.'],
  ['user', 'Accessible by default', 'High contrast, keyboard navigation, resizable text, and no audio-only cues.'],
  ['ai', 'Transparent AI', 'Summaries are never automatic, and answers cite transcript sources.'],
];

export default function About() {
  return (
    <div className="wrap stack">
      <div style={{ textAlign: 'center', maxWidth: 720, margin: '1rem auto' }}>
        <span className="badge teal">About SanketSetu</span>
        <h1 style={{ fontSize: '2.2rem', marginTop: '.6rem' }}>A bridge between signing and speaking</h1>
        <p lang="ne" style={{ fontWeight: 600 }}>संकेतसेतु = संकेत (sign) + सेतु (bridge)</p>
        <p className="muted">Most meetings in Nepal are not accessible to Deaf people. SanketSetu makes Nepali Sign Language a first-class way to take part, with people always in control of what is said on their behalf.</p>
      </div>
      <h2 style={{ textAlign: 'center' }}>What we stand for</h2>
      <div className="grid g3">{VALUES.map(([i, t, d]) => <div className="card" key={t}><span style={{ color: 'var(--brand)' }}><Icon name={i} size={24} /></span><h3 style={{ marginTop: '.5rem' }}>{t}</h3><p className="muted small">{d}</p></div>)}</div>
    </div>
  );
}
