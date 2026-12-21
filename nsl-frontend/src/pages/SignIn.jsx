import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Field } from '../components/ui.jsx';
import Logo from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import GoogleButton from '../components/GoogleButton.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function SignIn() {
  const { signIn, signInWithGoogle } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ email: '', password: '', keep: true });
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try { await signIn(f.email, f.password, f.keep); nav(loc.state?.from || '/dashboard', { replace: true }); } catch (err) { setError(err.message); }
    setBusy(false);
  }

  async function google(credential) {
    setError('');
    setBusy(true);
    try { await signInWithGoogle(credential, f.keep); nav(loc.state?.from || '/dashboard', { replace: true }); } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="art"><Logo onDark /><h1 style={{ fontSize: '2rem' }}>Welcome back to the conversation.</h1><p lang="ne" style={{ fontWeight: 600 }}>फेरि स्वागत छ</p><p>Pick up your meetings, transcripts and summaries right where you left off.</p></div>
      <div className="form"><div className="stack">
        <h1>Sign in</h1>
        <p className="muted">New here? <Link to="/signup">Create an account</Link></p>
        {error && <div className="notice bad" role="alert">{error}</div>}
        {note && <div className="notice" role="status">{note}</div>}
        <form className="stack" onSubmit={submit} noValidate>
          <Field label="Email">{(p) => <input {...p} type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
          <Field label="Password">{(p) => (
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input {...p} type={show ? 'text' : 'password'} autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
              <button type="button" className="btn" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            </div>)}
          </Field>
          <div className="row spread"><label className="row" style={{ margin: 0, fontWeight: 400 }}><input type="checkbox" checked={f.keep} onChange={(e) => setF({ ...f, keep: e.target.checked })} /> Keep me signed in</label><button type="button" className="btn ghost sm" onClick={() => setNote('Password reset is not connected yet.')}>Forgot?</button></div>
          <button className="btn primary block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <GoogleButton onCredential={google} onError={setNote} />
        <Link className="btn ghost block" to="/join"><Icon name="join" /> Join a meeting as guest</Link>
      </div></div>
    </div>
  );
}
