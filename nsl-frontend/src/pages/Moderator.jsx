import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import useMeeting from "../useMeeting";
import {
  addParticipant,
  deleteMessage,
  editMessage,
  loadPin,
  postMessage,
  publishMeeting,
  renameParticipant,
  savePin,
  setSpeaker,
} from "../api";

export default function Moderator() {
  const { id } = useParams();
  const [pin, setPin] = useState(() => loadPin(id));
  const [pinInput, setPinInput] = useState("");
  const { meeting, messages, connected, error: loadError } = useMeeting(id);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [newName, setNewName] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function run(action) {
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e.message);
    }
  }

  if (!pin) {
    return (
      <main className="page">
        <section className="card">
          <h2>Moderator PIN for meeting {id}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePin(id, pinInput);
              setPin(pinInput);
            }}
          >
            <input
              type="password"
              placeholder="PIN"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
            />
            <button type="submit">Open console</button>
          </form>
        </section>
      </main>
    );
  }

  if (!meeting) {
    return (
      <main className="page">
        <p className={loadError ? "error" : "muted"}>{loadError || "Loading meeting..."}</p>
      </main>
    );
  }

  const live = meeting.status === "live";
  const speaker = meeting.participants.find((p) => p.id === meeting.current_speaker_id);

  function send(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    run(async () => {
      await postMessage(id, value, "typed", pin);
      setText("");
    });
  }

  function add(e) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    run(async () => {
      await addParticipant(id, name, pin);
      setNewName("");
    });
  }

  function rename(person) {
    const name = window.prompt("New name", person.name);
    if (name && name.trim() && name.trim() !== person.name) {
      run(() => renameParticipant(id, person.id, name.trim(), pin));
    }
  }

  function edit(message) {
    const value = window.prompt("Edit this line", message.text);
    if (value && value.trim() && value.trim() !== message.text) {
      run(() => editMessage(id, message.id, { text: value.trim() }, pin));
    }
  }

  function remove(message) {
    if (window.confirm("Delete this line?")) {
      run(() => deleteMessage(id, message.id, pin));
    }
  }

  function reassign(message, value) {
    run(() => editMessage(id, message.id, { speaker_id: value === "" ? null : Number(value) }, pin));
  }

  function publish() {
    if (window.confirm("Publish this meeting? It becomes public and can no longer be edited.")) {
      run(() => publishMeeting(id, pin));
    }
  }

  return (
    <main className="page wide">
      <header className="bar">
        <div>
          <h1>{meeting.title}</h1>
          <small className="muted">Viewer link: {window.location.origin}/meeting/{id}</small>
          <span className={live ? "badge live" : "badge"}>{live ? "LIVE" : "PUBLISHED"}</span>{" "}
          <span className={connected ? "dot on" : "dot"} /> {connected ? "connected" : "reconnecting..."}
        </div>
        {live && <button onClick={publish}>Publish meeting</button>}
      </header>

      {(error || loadError) && <p className="error">{error || loadError}</p>}

      <div className="console">
        <section className="card">
          <h2>Transcript</h2>
          <div className="transcript">
            {messages.length === 0 && <p className="muted">No lines yet.</p>}
            {messages.map((m) => (
              <div className="line" key={m.id}>
                <div className="line-head">
                  <select
                    value={m.speaker_id ?? ""}
                    disabled={!live}
                    onChange={(e) => reassign(m, e.target.value)}
                  >
                    <option value="">Unknown speaker</option>
                    {meeting.participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <small className="muted">
                    {m.source} · {new Date(m.created_at).toLocaleTimeString()}
                  </small>
                  {live && (
                    <span className="actions">
                      <button className="ghost" onClick={() => edit(m)}>Edit</button>
                      <button className="ghost danger" onClick={() => remove(m)}>Delete</button>
                    </span>
                  )}
                </div>
                <p>{m.text}</p>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          {live && (
            <form onSubmit={send}>
              <input
                placeholder={`Type a line for ${speaker ? speaker.name : "Unknown speaker"}`}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button type="submit">Send</button>
            </form>
          )}
        </section>

        <section className="card">
          <h2>Who is speaking?</h2>
          <p className="muted">Now: <strong>{speaker ? speaker.name : "Unknown speaker"}</strong></p>

          {live && (
            <button
              className={meeting.current_speaker_id === null ? "speaker active" : "speaker"}
              onClick={() => run(() => setSpeaker(id, null, pin))}
            >
              Unknown speaker
            </button>
          )}

          {meeting.participants.map((p) => (
            <div className="person" key={p.id}>
              <button
                className={p.id === meeting.current_speaker_id ? "speaker active" : "speaker"}
                disabled={!live}
                onClick={() => run(() => setSpeaker(id, p.id, pin))}
              >
                {p.name}
              </button>
              {live && (
                <button className="ghost" onClick={() => rename(p)}>Rename</button>
              )}
            </div>
          ))}

          {live && (
            <form onSubmit={add}>
              <input
                placeholder="Add participant"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit">Add</button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}