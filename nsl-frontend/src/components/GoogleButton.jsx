import { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config.js';

// Google Identity Services: Google's own button. It hands us an ID token (credential), which the backend
// verifies at POST /auth/google. Needs VITE_GOOGLE_CLIENT_ID, and this page's origin listed under
// "Authorized JavaScript origins" of that client in Google Cloud Console.
let loading = null;
const loadScript = () => {
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = () => { loading = null; reject(new Error('Google sign-in could not load.')); };
    document.head.appendChild(s);
  });
  return loading;
};

export default function GoogleButton({ onCredential, onError, text = 'continue_with' }) {
  const box = useRef(null);
  const handler = useRef(onCredential);
  handler.current = onCredential;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!CONFIG.googleClientId) return undefined;
    let alive = true;
    loadScript().then(() => {
      if (!alive || !box.current) return;
      window.google.accounts.id.initialize({ client_id: CONFIG.googleClientId, callback: (r) => handler.current(r.credential) });
      window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text, width: Math.min(400, box.current.offsetWidth || 320) });
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [text]);

  if (!CONFIG.googleClientId) {
    return <button type="button" className="btn block" onClick={() => onError?.("Google sign-in isn't set up yet: VITE_GOOGLE_CLIENT_ID is missing in nsl-frontend/.env.")}>Continue with Google</button>;
  }
  if (failed) return <p className="small muted" role="status">Google sign-in couldn't load. Check your connection and reload the page.</p>;
  return <div ref={box} style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }} />;
}
