import { useEffect, useRef, useState } from "react";

const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const speechSupported = !!SR;

const FATAL = ["not-allowed", "service-not-allowed", "language-not-supported"];

// Dictation: calls onFinal(text) once per finished sentence
export function useDictation(active, lang, onFinal) {
  const [status, setStatus] = useState("Off");
  const [interim, setInterim] = useState("");
  const cb = useRef(onFinal);
  useEffect(() => {
    cb.current = onFinal;
  });

  useEffect(() => {
    if (!active) {
      setStatus("Off");
      setInterim("");
      return;
    }
    if (!SR) {
      setStatus("This browser has no speech recognition. Use Chrome or Edge.");
      return;
    }

    let stopped = false;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang;

    rec.onstart = () => setStatus("Listening...");
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const t = r[0].transcript.trim();
        if (r.isFinal) {
          if (t) cb.current(t);
        } else {
          live += t + " ";
        }
      }
      setInterim(live.trim());
    };
    rec.onerror = (e) => {
      if (FATAL.includes(e.error)) {
        stopped = true;
        setStatus(`Stopped: ${e.error}`);
      }
    };
    // Chrome ends the session after a pause, so start it again
    rec.onend = () => {
      setInterim("");
      if (!stopped) {
        try {
          rec.start();
        } catch {
          /* already starting */
        }
      }
    };

    try {
      rec.start();
    } catch {
      /* ignore */
    }
    return () => {
      stopped = true;
      rec.abort();
    };
  }, [active, lang]);

  return { status, interim };
}

// Voice output
export function speak(text) {
  if (!window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /[\u0900-\u097F]/.test(text) ? "ne-NP" : "en-US"; // Devanagari text vs English
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}