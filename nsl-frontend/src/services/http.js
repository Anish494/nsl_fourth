// Fetch helper for the FastAPI backend (nsl-platform)
import { ApiError } from './errors.js';
import { getToken } from './session.js';

export const API_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

export const wsUrl = (path) => API_URL.replace(/^http/, 'ws') + path;

// FastAPI errors are { detail: "text" } or, for validation errors, { detail: [{ msg }] }
function messageOf(data, status) {
  const detail = data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join('; ');
  return `Request failed (${status})`;
}

export async function request(path, { method = 'GET', body, pin, signal } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (pin) headers['X-Moderator-Pin'] = pin;
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(API_URL + path, { method, headers, signal, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(messageOf(data, response.status), response.status);
  return data;
}
