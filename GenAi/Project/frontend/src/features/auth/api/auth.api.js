import { httpClient } from "../../../shared/api/httpClient.js";

/**
 * Auth API layer — the only place the auth feature talks HTTP.
 * Every function resolves to the backend envelope's `data` field.
 *
 * @typedef {Object} PublicUser
 * @property {string} id
 * @property {string} name
 * @property {string} email
 * @property {boolean} emailVerified
 * @property {string} createdAt
 * @property {string} updatedAt
 *
 * @typedef {Object} Session
 * @property {PublicUser} user
 * @property {string} accessToken
 * @property {boolean} [emailSent] Only after sign-up: whether the verification email went out.
 */

/** Auth endpoints never trigger the refresh-and-retry interceptor. */
const noRefresh = { skipAuthRefresh: true };

/**
 * @param {{ name: string, email: string, password: string }} input
 * @returns {Promise<Session>}
 */
export async function registerUser(input) {
  const { data } = await httpClient.post("/auth/register", input, noRefresh);
  return data.data;
}

/**
 * @param {{ email: string, password: string }} input
 * @returns {Promise<Session>}
 */
export async function loginUser(input) {
  const { data } = await httpClient.post("/auth/login", input, noRefresh);
  return data.data;
}

/** @type {Promise<Session> | null} */
let inFlightRefresh = null;

/**
 * Exchange the httpOnly refresh cookie for a new session. Concurrent callers
 * share one request, because the server rotates the token on every refresh and
 * a second parallel call would present an already-rotated cookie.
 * @returns {Promise<Session>}
 */
export function refreshSession() {
  if (!inFlightRefresh) {
    inFlightRefresh = httpClient
      .post("/auth/refresh", undefined, noRefresh)
      .then(({ data }) => data.data)
      .finally(() => {
        inFlightRefresh = null;
      });
  }
  return inFlightRefresh;
}

/** @returns {Promise<null>} */
export async function logoutUser() {
  const { data } = await httpClient.post("/auth/logout", undefined, noRefresh);
  return data.data;
}

/**
 * Check the emailed code.
 * @param {string} code Six digits.
 * @returns {Promise<{ user: PublicUser }>}
 */
export async function verifyEmailCode(code) {
  const { data } = await httpClient.post("/auth/verify-email", { code });
  return data.data;
}

/** Email a new code. @returns {Promise<{ sent: true }>} */
export async function resendVerificationCode() {
  const { data } = await httpClient.post("/auth/resend-verification");
  return data.data;
}

/** @returns {Promise<{ user: PublicUser }>} */
export async function fetchCurrentUser() {
  const { data } = await httpClient.get("/auth/me");
  return data.data;
}
