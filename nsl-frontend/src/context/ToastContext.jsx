import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';

// Toasts (page 28) and a screen-reader announcer (page 27) in one provider.
// toast({ tone: 'success' | 'error' | 'offline' | 'info', message, action: { label, onClick }, duration })
const Ctx = createContext(null);
const ICON = { success: 'checkCircle', error: 'alertCircle', offline: 'wifiOff', info: 'bell' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [said, setSaid] = useState('');
  const timers = useRef(new Map());
  const offlineId = useRef(null);

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const toast = useCallback(({ tone = 'success', message, action, duration }) => {
    const id = `${Date.now()}${Math.random()}`;
    setToasts((t) => [...t.slice(-3), { id, tone, message, action }]);
    const ms = duration ?? (tone === 'error' ? 8000 : action ? 6000 : 3500);
    if (ms !== Infinity) timers.current.set(id, setTimeout(() => dismiss(id), ms));
    return id;
  }, [dismiss]);

  // Polite announcements that never move focus. Clearing first makes repeated messages re-announce.
  const announce = useCallback((text) => { setSaid(''); requestAnimationFrame(() => setSaid(text)); }, []);

  // A global offline notice. Only safe, local work continues; anything that needs the server waits for confirmation.
  useEffect(() => {
    const off = () => { if (!offlineId.current) offlineId.current = toast({ tone: 'offline', message: "You're offline. Changes that need the server will wait until you reconnect.", duration: Infinity }); };
    const on = () => { if (offlineId.current) { dismiss(offlineId.current); offlineId.current = null; toast({ tone: 'success', message: 'Back online.' }); } };
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    if (!navigator.onLine) off();
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, [toast, dismiss]);

  const value = useMemo(() => ({ toast, dismiss, announce }), [toast, dismiss, announce]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{said}</div>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            <Icon name={ICON[t.tone]} />
            <span className="grow">{t.message}</span>
            {t.action && <button className="toast-action" onClick={() => { t.action.onClick(); dismiss(t.id); }}>{t.action.label}</button>}
            {t.tone !== 'offline' && <button className="toast-x" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}><Icon name="x" size={14} /></button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
