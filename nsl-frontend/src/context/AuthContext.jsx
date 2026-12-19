import { createContext, useContext, useMemo, useState } from 'react';

const AuthCtx = createContext(null);
const KEY = 'skt.user';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

// Mock authentication. Replace the bodies with real calls; keep the exported shape.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(load);
  const save = (u) => { setUser(u); u ? localStorage.setItem(KEY, JSON.stringify(u)) : localStorage.removeItem(KEY); };

  const value = useMemo(() => ({
    user,
    async signIn(email, password) {
      await new Promise((r) => setTimeout(r, 400));
      if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6) throw new Error('Incorrect email or password. Please try again.');
      const name = email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      save({ name, nameDeva: '', email, role: 'Signer', location: 'Kathmandu' });
    },
    async signUp({ name, email, role }) {
      await new Promise((r) => setTimeout(r, 400));
      save({ name, nameDeva: '', email, role, location: '' });
    },
    updateProfile(patch) { save({ ...user, ...patch }); },
    signOut() { save(null); },
  }), [user]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
