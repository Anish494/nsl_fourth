import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import useMeeting from "../useMeeting";
import useSign from "../sign/useSign";
import { speak, speechSupported, stopSpeaking, useDictation } from "../speech/speech";
import { composeSentence } from "../api";

// If the backend answers 422 for this source value, change it to "typed"
const SPEECH_SOURCE = "speech";


// How long after the last signed word before a sentence is built automatically
const PAUSE_MS = 2000;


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
  const [signOn, setSignOn] = useState(false);
  const sign = useSign(id, pin, signOn && meeting?.status === "live");

  const [autoOn, setAutoOn] = useState(false);
  const [threshold, setThreshold] = useState(90);
  const [lastAuto, setLastAuto] = useState("");
  const handled = useRef(new Set());

  function toggleAuto() {
    // Whatever is on screen now was never auto-confirmed, so don't let it be posted later
    sign.predictions.forEach((p) => handled.current.add(p.pid));
    setAutoOn((v) => !v);
  }

  useEffect(() => {
    if (!autoOn || meeting?.status !== "live") return;
    for (const p of sign.predictions) {
      if (handled.current.has(p.pid)) continue;
      handled.current.add(p.pid);
      const top = p.top3[0];
      if (p.accepted && p.word && top && top.conf * 100 >= threshold) {
        run(async () => {
          await acceptWord(p.word);
          sign.dismiss(p.pid);
          setLastAuto(`${p.word} ${Math.round(top.conf * 100)}%`);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sign.predictions, autoOn, threshold]);


  const [dictOn, setDictOn] = useState(false);
  const [dictLang, setDictLang] = useState("en-US");
  const dictation = useDictation(dictOn && meeting?.status === "live", dictLang, (t) =>
    run(() => postMessage(id, t, SPEECH_SOURCE, pin))
  );

  const [voiceOn, setVoiceOn] = useState(false);
  const lastSpoken = useRef(0);

  function toggleVoice() {
    // Only lines that arrive after this click are read, never the old ones
    lastSpoken.current = Math.max(0, ...messages.map((m) => m.id));
    stopSpeaking();
    setVoiceOn((v) => !v);
  }

  useEffect(() => {
    if (!voiceOn || !meeting) return;
    const fresh = messages.filter((m) => m.id > lastSpoken.current);
    if (fresh.length === 0) return;
    lastSpoken.current = Math.max(...fresh.map((m) => m.id));
    for (const m of fresh) {
      if (m.source === SPEECH_SOURCE) continue; // don't read back what people just said aloud
      const who = meeting.participants.find((p) => p.id === m.speaker_id);
      speak(`${who ? who.name + ". " : ""}${m.text}`);
    }
  }, [messages, voiceOn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopSpeaking(), []);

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


  const [sentenceMode, setSentenceMode] = useState(false);
  const [buffer, setBuffer] = useState([]);
  const [composed, setComposed] = useState(null);
  const [composing, setComposing] = useState(false);
  const composeSeq = useRef(0);
  const composedFor = useRef("");

  function clearPhrase() {
    composeSeq.current++;
    composedFor.current = "";
    setBuffer([]);
    setComposed(null);
    setComposing(false);
  }

  function toggleSentenceMode() {
    clearPhrase();
    setSentenceMode((v) => !v);
  }

  function addToBuffer(word) {
    composeSeq.current++; // any answer still on its way is now out of date
    setComposing(false);
    setComposed(null);
    setBuffer((b) => [...b, word].slice(-8));
  }

  function removeWord(index) {
    composeSeq.current++;
    setComposing(false);
    setComposed(null);
    setBuffer((b) => b.filter((_, i) => i !== index));
  }

  // In sentence mode a confirmed word goes into the buffer, otherwise straight to the transcript
  async function acceptWord(word) {
    if (sentenceMode) addToBuffer(word);
    else await postMessage(id, word, "sign", pin);
  }

  async function makeSentence(words) {
    if (words.length === 0) return;
    composedFor.current = words.join("|"); // so a failure is not retried automatically
    const seq = ++composeSeq.current;
    setComposing(true);
    setError("");
    try {
      const result = await composeSentence(id, words, pin);
      if (seq === composeSeq.current) setComposed({ ...result, words });
    } catch (e) {
      if (seq === composeSeq.current) setError(e.message);
    } finally {
      if (seq === composeSeq.current) setComposing(false);
    }
  }

  // Pause timer: restarts whenever the buffer changes
  useEffect(() => {
    if (!sentenceMode || buffer.length === 0 || composed || composing) return;
    if (composedFor.current === buffer.join("|")) return;
    const timer = setTimeout(() => makeSentence(buffer), PAUSE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer, sentenceMode, composed, composing]);

  function postSentence(sentence) {
    const words = composed.words;
    run(async () => {
      await postMessage(id, sentence, "sign", pin, words);
      clearPhrase();
    });
  }

  function editSentence(sentence) {
    const value = window.prompt("Edit this sentence", sentence);
    if (value && value.trim()) postSentence(value.trim());
  }

  function postWordsOnly() {
    const words = composed.words;
    run(async () => {
      for (const w of words) await postMessage(id, w, "sign", pin);
      clearPhrase();
    });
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

  function confirmSign(prediction, label) {
    run(async () => {
      await acceptWord(label);
      sign.dismiss(prediction.pid);
    });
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

      {live && (
        <section className="card">
          <div className="sign-head">
            <h2>Sign input</h2>
            <button onClick={() => setSignOn((v) => !v)}>
              {signOn ? "Stop camera" : "Start camera"}
            </button>
          </div>

          <video
            ref={sign.videoRef}
            className="sign-video small"
            style={{ display: signOn ? "block" : "none" }}
            muted
            playsInline
          />

          {signOn && (
            <p className="muted">
              {sign.status} · {sign.fps} frames/s · left {sign.hands.left ? "✔" : "–"} · right{" "}
              {sign.hands.right ? "✔" : "–"}
            </p>
          )}

          <div className="auto-row">
            <label>
              <input type="checkbox" checked={autoOn} onChange={toggleAuto} /> Auto-confirm
            </label>
            <label className="muted">
              at or above {threshold}%
              <input
                type="range"
                min="60"
                max="99"
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
              />
            </label>
          </div>
          {autoOn && lastAuto && <p className="muted">Last auto-added: {lastAuto}</p>}

          <div className="auto-row">
            <label>
              <input type="checkbox" checked={sentenceMode} onChange={toggleSentenceMode} /> Build sentences from signs
            </label>
          </div>

          {sentenceMode && (buffer.length > 0 || composed) && (
            <div className="phrase">
              <p className="muted">
                Signed so far for <strong>{speaker ? speaker.name : "Unknown speaker"}</strong>:
              </p>
              <div className="prediction">
                {buffer.map((w, i) => (
                  <span className="token" key={i}>
                    {w}
                    <button className="ghost" onClick={() => removeWord(i)}>✕</button>
                  </span>
                ))}
                <button onClick={() => makeSentence(buffer)} disabled={composing}>
                  {composing ? "Thinking..." : "Make sentence now"}
                </button>
                <button className="ghost" onClick={clearPhrase}>Discard</button>
              </div>

              {!composed && !composing && (
                <p className="muted">A sentence is built automatically after a short pause.</p>
              )}

              {composed && (
                <div>
                  {composed.fallback && (
                    <p className="error">Gemini did not answer. Showing the plain words.</p>
                  )}
                  {composed.unclear && !composed.fallback && (
                    <p className="muted">The words are unclear. Check before posting.</p>
                  )}
                  {composed.candidates.map((c, i) => (
                    <div className="prediction" key={i}>
                      <button className={i === 0 ? "chip best" : "chip"} onClick={() => postSentence(c)}>
                        {c}
                      </button>
                      <button className="ghost" onClick={() => editSentence(c)}>Edit</button>
                    </div>
                  ))}
                  <button className="ghost" onClick={postWordsOnly}>Post words separately</button>
                </div>
              )}
            </div>
          )}

          {sign.predictions.length > 0 && (
            <>
              <p className="muted">
                Click a word to add it to the transcript for <strong>{speaker ? speaker.name : "Unknown speaker"}</strong>.
              </p>
              {sign.predictions.map((p) => (
                <div className="prediction" key={p.pid}>
                  {p.top3.map((t, i) => (
                    <button
                      key={t.label}
                      className={i === 0 && p.accepted ? "chip best" : "chip"}
                      onClick={() => confirmSign(p, t.label)}
                    >
                      {t.label} {Math.round(t.conf * 100)}%
                    </button>
                  ))}
                  <button className="ghost" onClick={() => sign.dismiss(p.pid)}>✕</button>
                </div>
              ))}
              <button className="ghost" onClick={sign.clear}>Clear all</button>
            </>
          )}
        </section>
      )}

      {live && (
        <section className="card">
          <h2>Speech</h2>
          {!speechSupported && <p className="error">Speech recognition needs Chrome or Edge.</p>}

          <div className="auto-row">
            <button onClick={() => setDictOn((v) => !v)}>
              {dictOn ? "Stop dictation" : "Start dictation"}
            </button>
            <select value={dictLang} onChange={(e) => setDictLang(e.target.value)}>
              <option value="en-US">English</option>
              <option value="ne-NP">Nepali</option>
              <option value="hi-IN">Hindi</option>
            </select>
            <span className="muted">{dictation.status}</span>
          </div>
          {dictOn && dictation.interim && <p className="muted">Hearing: {dictation.interim}</p>}

          <div className="auto-row">
            <label>
              <input type="checkbox" checked={voiceOn} onChange={toggleVoice} /> Read new sign and typed lines aloud
            </label>
          </div>
        </section>
      )}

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