import { useCallback, useEffect, useRef, useState } from 'react';

const MAX = 5;

/*
  Connection state for the live room (page 26). status: online | offline | reconnecting | restored
  - Going offline pauses anything that needs the server; the review queue keeps its sentences locally.
  - Reconnecting tries up to MAX times with growing delays. After success, onRestore() resyncs the transcript
    (the caller merges by message id, so nothing is duplicated) and the banner shows "Back online" briefly.
  - `check` decides whether an attempt succeeds. The default uses navigator.onLine; pass a function that calls
    GET /health on the real backend.
*/
export function useConnection({ onRestore, check } = {}) {
  const [status, setStatus] = useState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online');
  const [attempt, setAttempt] = useState(0);
  const timer = useRef(null);
  const restoreRef = useRef(onRestore);
  const checkRef = useRef(check);
  restoreRef.current = onRestore;
  checkRef.current = check;

  const tryOnce = useCallback(async (n) => {
    setStatus('reconnecting');
    setAttempt(n);
    let ok = false;
    try { ok = checkRef.current ? await checkRef.current() : navigator.onLine; } catch { ok = false; }
    if (ok) {
      try { await restoreRef.current?.(); } catch { /* the next poll will catch up */ }
      setStatus('restored');
      timer.current = setTimeout(() => setStatus('online'), 3000);
    } else if (n < MAX) {
      timer.current = setTimeout(() => tryOnce(n + 1), 1000 * n);
    } else {
      setStatus('offline');
    }
  }, []);

  const reconnect = useCallback(() => { clearTimeout(timer.current); tryOnce(1); }, [tryOnce]);

  useEffect(() => {
    const off = () => { clearTimeout(timer.current); setStatus('offline'); };
    const on = () => reconnect();
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); clearTimeout(timer.current); };
  }, [reconnect]);

  return { status, attempt, max: MAX, online: status === 'online' || status === 'restored', reconnect };
}
