import { useEffect, useRef, useState } from 'react';

// Opens the camera while `enabled` is true. status: idle | ready | denied | unsupported
export function useCamera(enabled) {
  const ref = useRef(null);
  const [status, setStatus] = useState('idle');

  useEffect(() => {
    if (!enabled) { setStatus('idle'); return undefined; }
    if (!navigator.mediaDevices?.getUserMedia) { setStatus('unsupported'); return undefined; }
    let stream;
    let cancelled = false;
    navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30 }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        if (ref.current) ref.current.srcObject = s;
        setStatus('ready');
      })
      .catch(() => !cancelled && setStatus('denied'));
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [enabled]);

  return { ref, status };
}
