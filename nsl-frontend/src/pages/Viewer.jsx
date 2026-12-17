import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import useMeeting from "../useMeeting";

export default function Viewer() {
  const { id } = useParams();
  const { meeting, messages, connected, error } = useMeeting(id);
  const [size, setSize] = useState(20);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  if (!meeting) {
    return (
      <main className="page">
        <p className={error ? "error" : "muted"}>{error || "Loading meeting..."}</p>
      </main>
    );
  }

  const live = meeting.status === "live";
  const speaker = meeting.participants.find((p) => p.id === meeting.current_speaker_id);

  return (
    <main className="page wide viewer">
      <header className="bar">
        <div>
          <h1>{meeting.title}</h1>
          <span className={live ? "badge live" : "badge"}>{live ? "LIVE" : "PUBLISHED"}</span>{" "}
          <span className={connected ? "dot on" : "dot"} /> {connected ? "connected" : "reconnecting..."}
        </div>
        <div className="sizes">
          <button className="ghost" onClick={() => setSize((s) => Math.max(14, s - 2))}>A-</button>
          <button className="ghost" onClick={() => setSize((s) => Math.min(48, s + 2))}>A+</button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {live ? (
        <p className="speaking">
          Speaking now: <strong>{speaker ? speaker.name : "Unknown speaker"}</strong>
        </p>
      ) : (
        <p className="notice">
          This meeting has been published. <Link to={`/public/${id}`}>Open the public record</Link>
        </p>
      )}

      <section className="card transcript big" style={{ fontSize: size }}>
        {messages.length === 0 && <p className="muted">Waiting for the first line...</p>}
        {messages.map((m) => (
          <div className="line" key={m.id}>
            <strong>{m.speaker_name}:</strong> {m.text}
          </div>
        ))}
        <div ref={endRef} />
      </section>
    </main>
  );
}