import { useCallback, useEffect, useRef, useState } from 'react';

// Camera access. status: idle | checking | prompt | ready | denied | unsupported
// - "prompt" means the browser hasn't been asked yet: show the explanation and an Allow button (page 21).
// - ref is a callback ref, so the stream attaches even when the <video> mounts after the stream starts.
export function useCamera(enabled) {
  const stream = useRef(null);
  const video = useRef(null);
  const [status, setStatus] = useState('idle');
  const [attempt, setAttempt] = useState(0);

  const ref = useCallback((el) => {
    video.current = el;
    if (el && stream.current && el.srcObject !== stream.current) el.srcObject = stream.current;
  }, []);

  useEffect(() => {
    if (!enabled) { setStatus('idle'); return undefined; }
    if (!navigator.mediaDevices?.getUserMedia) { setStatus('unsupported'); return undefined; }
    let cancelled = false;

    async function open() {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30 }, audio: false });
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        setStatus('ready');
      } catch (e) {
        if (!cancelled) setStatus(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : 'unsupported');
      }
    }

    (async () => {
      setStatus('checking');
      let state = 'prompt';
      try { state = (await navigator.permissions.query({ name: 'camera' })).state; } catch { /* Permissions API not available */ }
      if (cancelled) return;
      if (state === 'granted' || attempt > 0) open();
      else setStatus(state === 'denied' ? 'denied' : 'prompt');
    })();

    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [enabled, attempt]);

  // Called from the Allow camera / Retry button; this user gesture triggers the browser prompt
  const request = useCallback(() => setAttempt((a) => a + 1), []);

  // videoRef points at the mounted <video>, for hand tracking
  return { ref, videoRef: video, status, request };
}
