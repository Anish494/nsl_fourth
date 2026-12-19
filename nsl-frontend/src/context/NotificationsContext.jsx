import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { listNotifications, markAllNotificationsRead, markNotificationRead, respondInvitation, restoreNotification } from '../services/api.js';
import { useAuth } from './AuthContext.jsx';

// Shared so the sidebar badge and the notifications page always agree on the unread count
const Ctx = createContext(null);

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try { setItems(await listNotifications()); setError(''); } catch (e) { setError(e.message); }
  }, []);

  // Load on sign-in, then refresh every 30 seconds and whenever the tab comes back into view
  useEffect(() => {
    if (!user) { setItems(null); return undefined; }
    refresh();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30000);
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onShow); };
  }, [user?.id, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({
    items, error, refresh,
    unread: items ? items.filter((n) => !n.read).length : 0,
    async markRead(id) {
      setItems((list) => list.map((n) => (n.id === id ? { ...n, read: true } : n)));
      await markNotificationRead(id);
    },
    async markAll() {
      setItems((list) => list.map((n) => ({ ...n, read: true })));
      await markAllNotificationsRead();
    },
    async respond(id, accept) {
      const updated = await respondInvitation(id, accept);
      setItems((list) => (accept ? list.map((n) => (n.id === id ? updated : n)) : list.filter((n) => n.id !== id)));
      return updated;
    },
    async restore(n) {
      await restoreNotification(n);
      setItems((list) => [n, ...list.filter((x) => x.id !== n.id)].sort((a, b) => b.at.localeCompare(a.at)));
    },
  }), [items, error, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useNotifications = () => useContext(Ctx);
