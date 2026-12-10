import axios from "axios";

/**
 * Single Axios instance for every feature's API layer.
 *
 * Requests go to the relative `/api/v1` path; in development Vite proxies them
 * to the Express server, so cookies are same-origin and no CORS is needed.
 */
export const httpClient = axios.create({
  baseURL: "/api/v1",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

/**
 * Auth hooks injected at startup (see app/setupHttpClient.js). Keeping them
 * injectable avoids a circular import between this file, the store and the
 * auth feature.
 */
const authHandlers = {
  /** @type {() => string | null} */
  getAccessToken: () => null,
  /** @type {(() => Promise<string>) | null} */
  refreshAccessToken: null,
  /** @type {() => void} */
  onSessionExpired: () => {},
};

/**
 * Register how the client reads, refreshes and drops the access token.
 * @param {Partial<typeof authHandlers>} handlers
 */
export function configureAuthHandlers(handlers) {
  Object.assign(authHandlers, handlers);
}

// Attach the in-memory access token to every request.
httpClient.interceptors.request.use((config) => {
  const token = authHandlers.getAccessToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// On a 401, refresh once and replay the request. Auth endpoints opt out with
// `skipAuthRefresh: true` (a failed login is not an expired session).
httpClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const shouldRefresh =
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.skipAuthRefresh &&
      authHandlers.refreshAccessToken;

    if (!shouldRefresh) return Promise.reject(error);

    original._retry = true;
    try {
      const token = await authHandlers.refreshAccessToken();
      original.headers.Authorization = `Bearer ${token}`;
      return httpClient(original);
    } catch {
      authHandlers.onSessionExpired();
      return Promise.reject(error);
    }
  },
);

/**
 * `fetch` with the same auth behaviour as `httpClient`, for responses Axios
 * can't stream in the browser (server-sent events). On a 401 it refreshes the
 * access token once and replays the request.
 * @param {string} path Path under `/api/v1`, e.g. `/conversation`.
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
export async function authorizedFetch(path, init = {}) {
  const send = (token) =>
    fetch(`/api/v1${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...init.headers,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

  const response = await send(authHandlers.getAccessToken());
  if (response.status !== 401 || !authHandlers.refreshAccessToken) return response;

  let token;
  try {
    token = await authHandlers.refreshAccessToken();
  } catch {
    authHandlers.onSessionExpired();
    return response;
  }
  return send(token);
}
