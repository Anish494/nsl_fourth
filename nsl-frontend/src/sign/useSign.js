import { useEffect, useRef, useState } from "react";
import { wsUrl } from "../api";
import { buildFeatures } from "./features";

const MP_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629/";

const CLOSE_MESSAGES = {
  4401: "Wrong moderator PIN",
  4404: "Meeting not found",
  4409: "Meeting is already published",
};

export default function useSign(id, pin, active) {
  const videoRef = useRef(null);
  const nextPid = useRef(1);
  const [status, setStatus] = useState("Camera off");
  const [fps, setFps] = useState(0);
  const [hands, setHands] = useState({ left: false, right: false });
  const [predictions, setPredictions] = useState([]);

  useEffect(() => {
    if (!active || !pin) {
      setStatus("Camera off");
      setFps(0);
      setHands({ left: false, right: false });
      return;
    }

    let stopped = false;
    let stream = null;
    let socket = null;
    let holistic = null;
    let ready = false;
    let frames = 0;
    let seenHands = { left: false, right: false };
    let wasPresent = false;
    let handsDownAt = performance.now();

    const timer = setInterval(() => {
      setFps(frames);
      frames = 0;
      setHands(seenHands);
    }, 1000);

    async function start() {
      if (!window.Holistic) {
        setStatus("MediaPipe did not load. Check the script line in index.html.");
        return;
      }
      setStatus("Starting...");

      socket = new WebSocket(wsUrl(`/ws/meetings/${id}/sign?pin=${encodeURIComponent(pin)}`));
      socket.onmessage = (e) => {
        console.log(`hands lowered → prediction: ${Math.round(performance.now() - handsDownAt)} ms`);
        const msg = JSON.parse(e.data);
        if (msg.type === "ready") {
          ready = true;
          setStatus("Connected. Sign a word, then lower your hands.");
        } else if (msg.type === "prediction") {
          const item = { ...msg, pid: nextPid.current++ };
          setPredictions((prev) => [item, ...prev].slice(0, 6));
        }
      };
      socket.onclose = (e) => {
        ready = false;
        if (!stopped) setStatus(CLOSE_MESSAGES[e.code] || "Connection closed");
      };

      holistic = new window.Holistic({ locateFile: (file) => MP_BASE + file });
      holistic.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        enableSegmentation: false,
        refineFaceLandmarks: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      holistic.onResults((results) => {
        frames += 1;
        seenHands = { left: !!results.leftHandLandmarks, right: !!results.rightHandLandmarks };
        const present = seenHands.left || seenHands.right;
        if (wasPresent && !present) handsDownAt = performance.now();
        wasPresent = present;
        if (ready && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ t: performance.now(), f: buildFeatures(results) }));
        }
      });

      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, frameRate: 30 },
      });
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();

      const onFrame = async () => {
        if (stopped) return;
        try {
          await holistic.send({ image: video });
        } catch {
          return;
        }
        if (!stopped) video.requestVideoFrameCallback(onFrame);
      };
      video.requestVideoFrameCallback(onFrame);
    }

    start().catch((e) => setStatus(`Error: ${e.message}`));

    return () => {
      stopped = true;
      clearInterval(timer);
      if (socket) socket.close();
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (holistic) holistic.close();
    };
  }, [id, pin, active]);

  const dismiss = (pid) => setPredictions((prev) => prev.filter((p) => p.pid !== pid));
  const clear = () => setPredictions([]);

  return { videoRef, status, fps, hands, predictions, dismiss, clear };
}