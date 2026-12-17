import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createMeeting, listPublicMeetings, savePin } from "../api";

export default function Home() {
    const navigate = useNavigate();
    const [title, setTitle] = useState("");
    const [pin, setPin] = useState("");
    const [joinId, setJoinId] = useState("");
    const [meetings, setMeetings] = useState([]);
    const [error, setError] = useState("");

    useEffect(() => {
        listPublicMeetings()
            .then(setMeetings)
            .catch((e) => setError(e.message));
    }, []);

    async function handleCreate(event) {
        event.preventDefault();
        setError("");
        try {
            const meeting = await createMeeting(title, pin);
            savePin(meeting.id, pin);
            navigate(`/meeting/${meeting.id}/moderate`);
        } catch (e) {
            setError(e.message);
        }
    }

    function handleJoin(event) {
        event.preventDefault();
        if (joinId.trim()) navigate(`/meeting/${joinId.trim()}`);
    }

    return (
        <main className="page">
            <h1>NSL Meetings</h1>
            {error && <p className="error">{error}</p>}

            <section className="card">
                <h2>Start a meeting (moderator)</h2>
                <form onSubmit={handleCreate}>
                    <input
                        placeholder="Meeting title"
                        autoComplete="off"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                    />
                    <input
                        placeholder="Moderator PIN (4+ characters)"
                        type="password"
                        autoComplete="new-password"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                    />
                    <button type="submit">Create meeting</button>
                </form>
            </section>

            <section className="card">
                <h2>Watch a live meeting</h2>
                <form onSubmit={handleJoin}>
                    <input
                        placeholder="Meeting number"
                        value={joinId}
                        onChange={(e) => setJoinId(e.target.value)}
                    />
                    <button type="submit">Join</button>
                </form>
            </section>

            <section className="card">
                <h2>Public meetings</h2>
                {meetings.length === 0 && <p>No published meetings yet.</p>}
                <ul>
                    {meetings.map((m) => (
                        <li key={m.id}>
                            <Link to={`/public/${m.id}`}>{m.title}</Link>
                            {m.published_at && <small> · {new Date(m.published_at).toLocaleString()}</small>}
                        </li>
                    ))}
                </ul>
            </section>
        </main>
    );
}