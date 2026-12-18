const BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export function wsUrl(path) {
  return BASE.replace(/^http/, "ws") + path;
}

export const savePin = (id, pin) => sessionStorage.setItem(`pin:${id}`, pin);
export const loadPin = (id) => sessionStorage.getItem(`pin:${id}`);

async function request(path, { method = "GET", body, pin } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (pin) headers["X-Moderator-Pin"] = pin;

  const response = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail;
    let message = `Request failed (${response.status})`;
    if (typeof detail === "string") message = detail;
    else if (Array.isArray(detail)) message = detail.map((d) => d.msg).join("; ");
    throw new Error(message);
  }
  return data;
}

export const createMeeting = (title, pin) =>
  request("/meetings", { method: "POST", body: { title, pin } });

export const getMeeting = (id) => request(`/meetings/${id}`);

export const listPublicMeetings = () => request("/public/meetings");

export const listMessages = (id) => request(`/meetings/${id}/messages`);

export const addParticipant = (id, name, pin) =>
  request(`/meetings/${id}/participants`, { method: "POST", body: { name }, pin });

export const renameParticipant = (id, participantId, name, pin) =>
  request(`/meetings/${id}/participants/${participantId}`, { method: "PUT", body: { name }, pin });

export const setSpeaker = (id, participantId, pin) =>
  request(`/meetings/${id}/speaker`, { method: "PUT", body: { participant_id: participantId }, pin });

export const postMessage = (id, text, source, pin, rawWords) =>
  request(`/meetings/${id}/messages`, {
    method: "POST",
    body: rawWords ? { text, source, raw_words: rawWords } : { text, source },
    pin,
  });

export const composeSentence = (id, words, pin) =>
  request(`/meetings/${id}/messages/compose`, { method: "POST", body: { words }, pin });

export const editMessage = (id, messageId, changes, pin) =>
  request(`/meetings/${id}/messages/${messageId}`, { method: "PATCH", body: changes, pin });

export const deleteMessage = (id, messageId, pin) =>
  request(`/meetings/${id}/messages/${messageId}`, { method: "DELETE", pin });

export const publishMeeting = (id, pin) =>
  request(`/meetings/${id}/publish`, { method: "POST", pin });


export const getPublicMeeting = (id) => request(`/public/meetings/${id}`);