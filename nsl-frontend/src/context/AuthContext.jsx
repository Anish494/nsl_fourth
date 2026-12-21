import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { pinnedMeetings } from '../services/creds.js';
import { request } from '../services/http.js';
import { clearToken, getToken, setToken } from '../services/session.js';

const AuthCtx = createContext(null);
const USER_KEY = 'skt.user';

// Backend user (nsl-platform/app/schemas.py UserOut) -> the shape the pages use
const toUser = (u) => ({
  id: u.id, name: u.name, nameDeva: u.name_deva, email: u.email, role: u.role, location: u.location,
  picture: u.picture, google: u.google, hasPassword: u.has_password,
});

// A cached user shows the app at once; it is only trusted together with a session token
const cached = () => {
  if (!getToken()) return null;
  try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
};

// Real accounts (email/password and Google) against the FastAPI backend. The exported shape is unchanged.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(cached);
  const save = useCallback((u) => {
    setUser(u);
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u)); else localStorage.removeItem(USER_KEY);
  }, []);

  // Check the stored session once on load; an expired or revoked one signs out
  useEffect(() => {
    if (!getToken()) { save(null); return; }
    request('/auth/me').then((u) => save(toUser(u))).catch((e) => { if (e.status === 401) { clearToken(); save(null); } });
  }, [save]);

  // After any sign-in: keep the session, and link meetings this browser created before signing in
  const finish = useCallback(async ({ token, user: u }, keep = true) => {
    setToken(token, keep);
    save(toUser(u));
    const meetings = pinnedMeetings();
    if (meetings.length) await request('/auth/claim', { method: 'POST', body: { meetings } }).catch(() => {});
  }, [save]);

  const value = useMemo(() => ({
    user,
    async signIn(email, password, keep = true) {
      await finish(await request('/auth/login', { method: 'POST', body: { email, password } }), keep);
    },
    async signUp({ name, email, password, role }) {
      await finish(await request('/auth/register', { method: 'POST', body: { name, email, password, role } }));
    },
    async signInWithGoogle(credential, keep = true) {
      await finish(await request('/auth/google', { method: 'POST', body: { credential } }), keep);
    },
    // Shows the change at once, then keeps whatever the server stored. Returns false if it failed.
    async updateProfile(patch) {
      save({ ...user, ...patch });
      try {
        const body = { name: patch.name, name_deva: patch.nameDeva, email: patch.email, role: patch.role, location: patch.location };
        save(toUser(await request('/auth/me', { method: 'PATCH', body })));
        return true;
      } catch {
        request('/auth/me').then((u) => save(toUser(u))).catch(() => {});
        return false;
      }
    },
    signOut() {
      request('/auth/logout', { method: 'POST' }).catch(() => {}); // sends the token before it is cleared below
      clearToken();
      save(null);
    },
  }), [user, finish, save]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
