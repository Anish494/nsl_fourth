// The signed-in session token from the backend (POST /auth/login, /auth/register, /auth/google).
// "Keep me signed in" keeps it in localStorage; otherwise in sessionStorage, which ends with the browser tab.
const KEY = 'skt.token';

export const getToken = () => localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || '';

export function setToken(token, keep = true) {
  clearToken();
  (keep ? localStorage : sessionStorage).setItem(KEY, token);
}

export function clearToken() {
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
}
