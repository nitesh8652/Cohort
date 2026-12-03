import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

/**
 * @typedef {import("../types/user.js").TokenPayload} TokenPayload
 * @typedef {import("../types/user.js").TokenPair} TokenPair
 */

export const ACCESS_TOKEN_TTL = "15m";
export const REFRESH_TOKEN_TTL = "7d";
export const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Sign a short-lived access token.
 * @param {TokenPayload} payload `{ id, email }`.
 * @returns {string} Signed JWT valid for 15 minutes.
 */
export function signAccessToken({ id, email }) {
  return jwt.sign({ id, email }, env.ACCESS_TOKEN_SECRET, { expiresIn: ACCESS_TOKEN_TTL });
}

/**
 * Sign a long-lived refresh token. A random `jti` guarantees every rotation
 * produces a distinct token.
 * @param {TokenPayload} payload `{ id, email }`.
 * @returns {string} Signed JWT valid for 7 days.
 */
export function signRefreshToken({ id, email }) {
  return jwt.sign({ id, email }, env.REFRESH_TOKEN_SECRET, {
    expiresIn: REFRESH_TOKEN_TTL,
    jwtid: randomUUID(),
  });
}

/**
 * Issue a fresh access/refresh token pair for a user.
 * @param {{ _id: { toString(): string }, email: string }} user The user.
 * @returns {TokenPair} The new token pair.
 */
export function issueTokenPair(user) {
  const payload = { id: user._id.toString(), email: user.email };
  return { accessToken: signAccessToken(payload), refreshToken: signRefreshToken(payload) };
}

/**
 * Verify an access token.
 * @param {string} token Bearer token.
 * @returns {TokenPayload} The decoded payload.
 * @throws {jwt.JsonWebTokenError | jwt.TokenExpiredError} When invalid or expired.
 */
export function verifyAccessToken(token) {
  const { id, email } = /** @type {jwt.JwtPayload & TokenPayload} */ (
    jwt.verify(token, env.ACCESS_TOKEN_SECRET)
  );
  return { id, email };
}

/**
 * Verify a refresh token.
 * @param {string} token Refresh token from the cookie.
 * @returns {TokenPayload} The decoded payload.
 * @throws {jwt.JsonWebTokenError | jwt.TokenExpiredError} When invalid or expired.
 */
export function verifyRefreshToken(token) {
  const { id, email } = /** @type {jwt.JwtPayload & TokenPayload} */ (
    jwt.verify(token, env.REFRESH_TOKEN_SECRET)
  );
  return { id, email };
}
