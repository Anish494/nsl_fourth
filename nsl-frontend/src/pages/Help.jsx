import { useState } from 'react';
import { Field } from '../components/ui.jsx';
import { FAQ } from '../services/data.js';

export default function Help() {
  const [q, setQ] = useState('');
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ topic: 'Technical issue', message: '' });
  const items = FAQ.filter((x) => (x.q + x.a).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="wrap stack" style={{ maxWidth: 820 }}>
      <h1>How can we help?</h1>
      <input type="search" aria-label="Search help" placeholder="Search: camera, summary, sentence review…" value={q} onChange={(e) => setQ(e.target.value)} />
      <section className="card"><h2>Frequently asked</h2>{items.length ? items.map((x) => <details className="faq" key={x.q}><summary>{x.q}</summary><p className="muted" style={{ marginTop: '.4rem' }}>{x.a}</p></details>) : <p className="muted">No answers match. Try the form below.</p>}</section>
      <section className="card stack"><h2>Contact support</h2><p className="muted small">We aim to reply within one working day. Tell us if you need a video relay.</p>
        {sent ? <div className="notice ok" role="status">Message sent. Thank you. (Demo: nothing was actually sent.)</div> : (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); if (f.message.trim()) setSent(true); }}>
            <Field label="Topic">{(p) => <select {...p} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>{['Technical issue', 'Accessibility', 'Privacy', 'Other'].map((t) => <option key={t}>{t}</option>)}</select>}</Field>
            <Field label="Message">{(p) => <textarea {...p} required value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />}</Field>
            <div><button className="btn primary">Send message</button></div>
          </form>)}
      </section>
    </div>
  );
}
