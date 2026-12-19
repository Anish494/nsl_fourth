import { useEffect, useState } from 'react';
import { Field, initials } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { listMeetings } from '../services/api.js';

export default function Profile() {
  const { user, updateProfile } = useAuth();
  const [f, setF] = useState(user);
  const [photo, setPhoto] = useState('');
  const [saved, setSaved] = useState(false);
  const [stats, setStats] = useState(null);
  useEffect(() => { listMeetings({ days: 365 }).then((ms) => setStats({ meetings: ms.length, sentences: ms.reduce((a, m) => a + m.sentences, 0), published: ms.filter((m) => m.published).length })); }, []);
  const set = (k, v) => { setF({ ...f, [k]: v }); setSaved(false); };
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <h1>Profile</h1>
      <div className="card row spread">
        <div className="row">{photo ? <img src={photo} alt="" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }} /> : <span className="avatar" style={{ width: 72, height: 72, fontSize: '1.4rem' }}>{initials(user.name)}</span>}
          <div><h2 style={{ margin: 0 }}>{user.name}</h2><span className="muted">{user.email}{user.location && ` · ${user.location}`}</span></div></div>
        <label className="btn" style={{ margin: 0 }}>Change photo<input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && setPhoto(URL.createObjectURL(e.target.files[0]))} /></label>
      </div>
      {stats && <div className="grid g3">{[['Meetings', stats.meetings], ['Sentences', stats.sentences], ['Published', stats.published]].map(([l, v]) => <div className="card stat" style={{ textAlign: 'center' }} key={l}><b>{v}</b><span className="muted small">{l}</span></div>)}</div>}
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); updateProfile(f); setSaved(true); }}>
        <h2>Personal information</h2>
        <div className="grid g2">
          <Field label="Full name">{(p) => <input {...p} type="text" value={f.name} onChange={(e) => set('name', e.target.value)} />}</Field>
          <Field label="Name in Devanagari">{(p) => <input {...p} type="text" lang="ne" value={f.nameDeva} onChange={(e) => set('nameDeva', e.target.value)} />}</Field>
          <Field label="Email">{(p) => <input {...p} type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />}</Field>
          <Field label="Communication preference" hint="A preference only. It does not limit any feature.">{(p) => <select {...p} value={f.role} onChange={(e) => set('role', e.target.value)}><option>Signer</option><option>Hearing</option><option>Interpreter</option></select>}</Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>{saved && <span className="notice ok small" role="status">Saved</span>}<button type="button" className="btn" onClick={() => { setF(user); setSaved(false); }}>Cancel</button><button className="btn primary">Save changes</button></div>
      </form>
    </div>
  );
}
