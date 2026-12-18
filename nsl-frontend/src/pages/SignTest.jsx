import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { loadPin, wsUrl } from "../api";
import { buildFeatures } from "../sign/features";

const CLOSE_MESSAGES = {
  4401: "Wrong moderator PIN",
  4404: "Meeting not found",
  4409: "Meeting is already published",
};

export default function SignTest() {
  const { id } = useParams();
  const videoRef = useRef(null);
  const [status, setStatus] = useState("Starting...");
  const [fps, setFps] = useState(0);
  const [hands, setHands] = useState({ left: false, right: false });
  const [predictions, setPredictions] = useState([]);

  useEffect(() => {
    let stopped = false;
    let stream = null;
    let socket = null;
    let holistic = null;
    let ready = false;
    let frames = 0;
    let seenHands = { left: false, right: false };
    let sendMs = 0;
    let presented = 0;
    let lastPresented = 0;

    const timer = setInterval(() => {
      console.log(
        `processed ${frames}/s · camera delivered ${presented - lastPresented}/s · MediaPipe ${sendMs.toFixed(0)} ms per frame`
      );
      lastPresented = presented;
      setFps(frames);
      frames = 0;
      setHands(seenHands);
    }, 1000);

    async function start() {
      const pin = loadPin(id);
      if (!pin) {
        setStatus("No PIN saved for this meeting. Open the moderator console first and enter it.");
        return;
      }
      if (!window.Holistic) {
        setStatus("MediaPipe did not load. Check the script line in index.html.");
        return;
      }

      socket = new WebSocket(wsUrl(`/ws/meetings/${id}/sign?pin=${encodeURIComponent(pin)}`));
      socket.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "ready") {
          ready = true;
          setStatus("Connected. Sign a word, then lower your hands.");
        } else if (msg.type === "prediction") {
          setPredictions((prev) => [msg, ...prev].slice(0, 8));
        }
      };
      socket.onclose = (e) => {
        ready = false;
        if (!stopped) setStatus(CLOSE_MESSAGES[e.code] || "Connection closed");
      };

      holistic = new window.Holistic({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629/${file}`,
      });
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

      const onFrame = async (now, meta) => {
        if (stopped) return;
        presented = meta.presentedFrames;
        const t0 = performance.now();
        try {
          await holistic.send({ image: video });
        } catch {
          return;
        }
        sendMs = sendMs * 0.9 + (performance.now() - t0) * 0.1;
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
  }, [id]);

  return (
    <main className="page wide">
      <Link to={`/meeting/${id}/moderate`}>← Moderator console</Link>
      <h1>Sign test, meeting {id}</h1>
      <p>{status}</p>

      <div className="console">
        <section className="card">
          <video ref={videoRef} className="sign-video" muted playsInline />
          <p className="muted">
            Processing {fps} frames/s · left hand {hands.left ? "✔" : "–"} · right hand{" "}
            {hands.right ? "✔" : "–"}
          </p>
        </section>

        <section className="card">
          <h2>Predictions</h2>
          {predictions.length === 0 && <p className="muted">Nothing yet.</p>}
          {predictions.map((p, i) => (
            <div className="line" key={i}>
              <strong>{p.accepted ? p.word : "(not accepted)"}</strong>
              <div className="muted">
                {p.top3.map((t) => `${t.label} ${Math.round(t.conf * 100)}%`).join(" · ")}
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}