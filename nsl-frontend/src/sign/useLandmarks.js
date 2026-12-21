import { useEffect, useRef, useState } from 'react';
import { buildFeatures } from './features.js';

// MediaPipe Holistic, the same version the backend scripts and the old console were tested with
const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629/';
let loading = null;

// Loads holistic.js once per page. No <script> tag in index.html is needed.
export function loadHolistic() {
  if (window.Holistic) return Promise.resolve(window.Holistic);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${MP_BASE}holistic.js`;
      s.crossOrigin = 'anonymous';
      s.onload = () => (window.Holistic ? resolve(window.Holistic) : reject(new Error('MediaPipe loaded without Holistic')));
      s.onerror = () => { loading = null; s.remove(); reject(new Error('Could not load MediaPipe')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

const waitForVideo = (video) => (video.readyState >= 2 ? Promise.resolve() : new Promise((r) => video.addEventListener('loadeddata', r, { once: true })));

/*
  Runs MediaPipe Holistic on the camera video and reports every processed frame.
  onFrame(t, features, hands, bodyAndHands): t = performance.now() in ms, features = 291 numbers (33 pose × 5 + 2 hands × 21 × 3, no face mesh),
  hands = { left, right } booleans. Only landmarks leave the device, never video.
  status: idle | loading | running | error
*/
export function useLandmarks({ videoRef, active, onFrame, restartKey = 0 }) {
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [fps, setFps] = useState(0);
  const cb = useRef(onFrame);
  cb.current = onFrame;

  useEffect(() => {
    if (!active) { setStatus('idle'); return undefined; }
    let stopped = false;
    let holistic = null;
    let frames = 0;
    const counter = setInterval(() => { setFps(frames); frames = 0; }, 1000);

    (async () => {
      setStatus('loading');
      setError('');
      try {
        const Holistic = await loadHolistic();
        const video = videoRef.current;
        if (stopped || !video) return;
        await waitForVideo(video);
        if (stopped) return;
        holistic = new Holistic({ locateFile: (file) => MP_BASE + file });
        // No face extraction: face refinement and segmentation are off, and the face mesh is dropped unread below.
        // (Holistic's graph has no switch to skip face detection entirely; it is never used or sent.)
        holistic.setOptions({ modelComplexity: 1, smoothLandmarks: true, enableSegmentation: false, refineFaceLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        holistic.onResults((results) => {
          if (stopped) return;
          frames += 1;
          // Keep only pose and hands. results.faceLandmarks (468 points) is never read, stored or sent.
          const { poseLandmarks, leftHandLandmarks, rightHandLandmarks } = results;
          const bodyAndHands = { poseLandmarks, leftHandLandmarks, rightHandLandmarks };
          cb.current(performance.now(), buildFeatures(bodyAndHands), { left: !!leftHandLandmarks, right: !!rightHandLandmarks }, bodyAndHands);
        });
        setStatus('running');
        const next = (fn) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(fn) : requestAnimationFrame(fn));
        const loop = async () => {
          if (stopped) return;
          try { await holistic.send({ image: video }); } catch (e) { if (!stopped) { setError(e.message || 'Hand tracking stopped'); setStatus('error'); } return; }
          next(loop);
        };
        next(loop);
      } catch (e) {
        if (!stopped) { setError(e.message || 'Hand tracking could not start'); setStatus('error'); }
      }
    })();

    return () => {
      stopped = true;
      clearInterval(counter);
      try { holistic?.close(); } catch { /* already closed */ }
    };
  }, [active, videoRef, restartKey]);

  return { status, error, fps };
}
