import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getPublicMeeting } from "../api";

export default function PublicMeeting() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    setError("");
    getPublicMeeting(id)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <main className="page">
        <p className="error">{error}</p>
        <Link to="/">Back to home</Link>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="page">
        <p className="muted">Loading...</p>
      </main>
    );
  }

  return (
    <main className="page wide">
      <Link to="/">← All meetings</Link>
      <h1>{data.title}</h1>
      {data.published_at && (
        <p className="muted">Published {new Date(data.published_at).toLocaleString()}</p>
      )}

      <section className="card">
        <h2>Summary</h2>
        <p className={data.summary ? "" : "muted"}>
          {data.summary || "The summary is not available yet."}
        </p>
      </section>

      <section className="card">
        <h2>Transcript</h2>
        {data.messages.map((m) => (
          <div className="line" key={m.id}>
            <div className="line-head">
              <strong>{m.speaker_name}</strong>
              <small className="muted">
                {new Date(m.created_at).toLocaleTimeString()} · {m.source} · speaker set by {m.assigned_by}
              </small>
            </div>
            <p>{m.text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}