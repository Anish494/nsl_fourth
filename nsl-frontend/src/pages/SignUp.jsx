import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Field } from '../components/ui.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import Logo from '../components/Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const strength = (p) => {
  const s = [p.length >= 8, /\d/.test(p), /[^A-Za-z0-9]/.test(p), /[A-Z]/.test(p)].filter(Boolean).length;
  return p ? ['Weak', 'Weak', 'Medium', 'Strong', 'Strong'][s] : '';
};

export default function SignUp() {
  const { signUp, signInWithGoogle } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'Signer', terms: false });
  const [errs, setErrs] = useState({});
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    const er = {};
    if (!f.name.trim()) er.name = 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = 'Enter a valid email address.';
    if (f.password.length < 8) er.password = 'Use at least 8 characters.';
    if (!f.terms) er.terms = 'Please accept the terms to continue.';
    setErrs(er);
    setError('');
    if (Object.keys(er).length) return;
    setBusy(true);
    try { await signUp(f); nav('/dashboard'); } catch (err) { setError(err.message); }
    setBusy(false);
  }

  async function google(credential) {
    setError('');
    setBusy(true);
    try { await signInWithGoogle(credential); nav('/dashboard'); } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="art"><Logo onDark /><h1 style={{ fontSize: '2rem' }}>Join a community that signs, speaks and types.</h1>
        <p>Sentences are accepted automatically unless you edit or reject them.</p><p>Summaries only when you ask.</p><p>Private meetings stay private.</p><p lang="ne" style={{ fontWeight: 600 }}>संकेतसेतु – सबैका लागि संवाद</p></div>
      <div className="form"><div className="stack">
        <h1>Create your account</h1>
        <p className="muted">Already registered? <Link to="/signin">Sign in</Link></p>
        {error && <div className="notice bad" role="alert">{error}</div>}
        {note && <div className="notice" role="status">{note}</div>}
        <GoogleButton text="signup_with" onCredential={google} onError={setNote} />
        <p className="small muted" style={{ textAlign: 'center', margin: 0 }}>or with email</p>
        <form className="stack" onSubmit={submit} noValidate>
          <Field label="Full name" error={errs.name}>{(p) => <input {...p} type="text" autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} />}</Field>
          <Field label="Email" error={errs.email}>{(p) => <input {...p} type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} />}</Field>
          <Field label="Password" error={errs.password} hint={strength(f.password) && `${strength(f.password)} strength · add a number and a symbol`}>{(p) => <input {...p} type="password" autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} />}</Field>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label">How do you mostly communicate?</legend>
            <div className="choice">{['Signer', 'Hearing', 'Interpreter'].map((r) => <label key={r}><input type="radio" name="role" checked={f.role === r} onChange={() => set('role', r)} />{r}</label>)}</div>
            <p className="hint">This is only a preference. You can use every feature whichever you choose.</p>
          </fieldset>
          <div><label className="row" style={{ fontWeight: 400 }}><input type="checkbox" checked={f.terms} onChange={(e) => set('terms', e.target.checked)} /> I agree to the Terms and Privacy Policy</label>{errs.terms && <div className="err" role="alert">{errs.terms}</div>}</div>
          <button className="btn primary block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
      </div></div>
    </div>
  );
}
