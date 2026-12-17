import { useEffect, useState } from "react";
import { getMeeting, listMessages, wsUrl } from "./api";

export default function useMeeting(id) {
  const [meeting, setMeeting] = useState(null);
  const [messages, setMessages] = useState([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let socket = null;
    let retryTimer = null;
    let closed = false;

    async function loadSnapshot() {
      try {
        const [m, list] = await Promise.all([getMeeting(id), listMessages(id)]);
        if (closed) return;
        setMeeting(m);
        setMessages(list);
        setError("");
      } catch (e) {
        if (!closed) setError(e.message);
      }
    }

    function handle(event) {
      const { type, ...data } = event;

      if (type === "message" || type === "message_updated") {
        setMessages((prev) =>
          prev.some((m) => m.id === data.id)
            ? prev.map((m) => (m.id === data.id ? data : m))
            : [...prev, data]
        );
      } else if (type === "message_deleted") {
        setMessages((prev) => prev.filter((m) => m.id !== data.id));
      } else if (type === "speaker_changed") {
        setMeeting((m) => m && { ...m, current_speaker_id: data.speaker_id });
      } else if (type === "participant_added") {
        setMeeting((m) =>
          m && !m.participants.some((p) => p.id === data.id)
            ? { ...m, participants: [...m.participants, { id: data.id, name: data.name }] }
            : m
        );
      } else if (type === "participant_renamed") {
        setMeeting((m) =>
          m && { ...m, participants: m.participants.map((p) => (p.id === data.id ? { ...p, name: data.name } : p)) }
        );
        setMessages((prev) =>
          prev.map((m) => (m.speaker_id === data.id ? { ...m, speaker_name: data.name } : m))
        );
      } else if (type === "meeting_published") {
        setMeeting((m) => m && { ...m, status: "published" });
      }
    }

    function connect() {
      socket = new WebSocket(wsUrl(`/ws/meetings/${id}`));

      socket.onopen = () => {
        setConnected(true);
        loadSnapshot();
      };
      socket.onmessage = (e) => handle(JSON.parse(e.data));
      socket.onclose = (e) => {
        setConnected(false);
        if (closed) return;
        if (e.code === 4404) {
          setError("Meeting not found");
          return;
        }
        retryTimer = setTimeout(connect, 2000);
      };
    }

    connect();

    return () => {
      closed = true;
      clearTimeout(retryTimer);
      if (socket) socket.close();
    };
  }, [id]);

  return { meeting, messages, connected, error };
}