// Tiny wrapper around fetch for the TixCore API.
// Every error from the API looks like { error: { code, message, details } }; it's thrown as an Error
// with .status, .code and .details so pages can react (e.g. SEAT_TAKEN → refresh the seat map).

const TOKEN_KEY = "tixcore.token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

let onUnauthorized = () => {};
export const handleUnauthorized = (fn) => (onUnauthorized = fn);

export async function api(path, { method = "GET", body, form, headers = {} } = {}) {
  const token = getToken();
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form; // multipart: the browser sets Content-Type with the boundary
  else if (body !== undefined) {
    h["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const res = await fetch(`/api${path}`, { method, headers: h, body: payload });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error?.message ?? `Request failed (${res.status})`);
    Object.assign(err, { status: res.status, code: data?.error?.code, details: data?.error?.details });
    if (res.status === 401 && token) onUnauthorized(); // token expired (1 hour) or user gone
    throw err;
  }
  return data;
}
