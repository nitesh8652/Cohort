import { env } from "../config/env.js";
import {
  clearRefreshToken,
  createUser,
  findUserByEmail,
  findUserByIdWithRefreshToken,
  updateRefreshToken,
} from "../DAO/user.dao.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isEmailVerified, resendVerificationCode, sendVerificationCode, verifyEmailCode } from "../services/auth/verification.service.js";
import { issueTokenPair, REFRESH_TOKEN_MAX_AGE_MS, verifyRefreshToken } from "../utils/jwt.js";

/**
 * @typedef {import("../types/user.js").UserDocument} UserDocument
 * @typedef {import("../types/user.js").PublicUser} PublicUser
 * @typedef {import("../types/user.js").RegisterInput} RegisterInput
 * @typedef {import("../types/user.js").LoginInput} LoginInput
 */

const REFRESH_COOKIE = "refreshToken";

/** @type {import("express").CookieOptions} */
const refreshCookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: REFRESH_TOKEN_MAX_AGE_MS,
  path: "/api/v1/auth",
};

/** Same attributes minus `maxAge`, as required to clear the cookie. */
const { maxAge: _maxAge, ...clearCookieOptions } = refreshCookieOptions;

/**
 * Map a user document to its public representation.
 * @param {UserDocument} user User document.
 * @returns {PublicUser} User without password or refresh token.
 */
function toPublicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    emailVerified: isEmailVerified(user),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Issue a new token pair, persist the refresh token and set its cookie.
 * @param {import("express").Response} res Express response.
 * @param {UserDocument} user Authenticated user.
 * @returns {Promise<string>} The new access token.
 */
async function startSession(res, user) {
  const { accessToken, refreshToken } = issueTokenPair(user);
  await updateRefreshToken(user._id, refreshToken);
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions);
  return accessToken;
}

/**
 * Read the refresh token cookie, if present.
 * @param {import("express").Request} req Express request.
 * @returns {string | undefined} The raw refresh token.
 */
function readRefreshCookie(req) {
  const token = req.cookies?.[REFRESH_COOKIE];
  return typeof token === "string" && token.length > 0 ? token : undefined;
}

/**
 * `POST /api/v1/auth/register` — create an account and start a session.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 409 when the email is already registered.
 */
export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = /** @type {RegisterInput} */ (req.body);

  const existing = await findUserByEmail(email);
  if (existing) {
    throw new AppError(409, "Email already registered", [
      { field: "email", message: "An account with this email already exists" },
    ]);
  }

  const user = await createUser({ name, email, password });
  const accessToken = await startSession(res, user);
  // Signed in either way: if the email failed, the user can ask for a new code.
  const emailSent = await sendVerificationCode(user);

  sendSuccess(res, 201, "Registration successful", { user: toPublicUser(user), accessToken, emailSent });
});

/**
 * `POST /api/v1/auth/verify-email` — check the emailed code.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 400 when wrong or expired, 429 after too many wrong codes.
 */
export const verifyEmail = asyncHandler(async (req, res) => {
  const user = await verifyEmailCode(req.user, req.body.code);
  sendSuccess(res, 200, "Email verified", { user: toPublicUser(user) });
});

/**
 * `POST /api/v1/auth/resend-verification` — email a new code.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 400 when already verified, 429 when asked again too soon.
 */
export const resendVerification = asyncHandler(async (req, res) => {
  const sent = await resendVerificationCode(req.user);
  if (!sent) throw new AppError(502, "We couldn't send the email. Please try again in a moment.");
  sendSuccess(res, 200, "Verification code sent", { sent: true });
});

/**
 * `POST /api/v1/auth/login` — verify credentials and start a session.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 401 "Invalid credentials" for an unknown email or wrong password.
 */
export const login = asyncHandler(async (req, res) => {
  const { email, password } = /** @type {LoginInput} */ (req.body);

  const user = await findUserByEmail(email);
  const valid = user ? await user.comparePassword(password) : false;
  if (!user || !valid) {
    throw new AppError(401, "Invalid credentials");
  }

  const accessToken = await startSession(res, user);

  sendSuccess(res, 200, "Login successful", { user: toPublicUser(user), accessToken });
});

/**
 * `POST /api/v1/auth/refresh` — rotate the refresh token and issue a new
 * access token. The cookie must exactly match the persisted token.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 401 when the cookie is missing, invalid, expired or revoked.
 */
export const refresh = asyncHandler(async (req, res) => {
  const token = readRefreshCookie(req);
  if (!token) {
    throw new AppError(401, "Refresh token missing");
  }

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
    throw new AppError(401, "Invalid refresh token");
  }

  const user = await findUserByIdWithRefreshToken(payload.id);
  if (!user || !user.refreshToken || user.refreshToken !== token) {
    res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
    throw new AppError(401, "Invalid refresh token");
  }

  const accessToken = await startSession(res, user);

  sendSuccess(res, 200, "Token refreshed", { user: toPublicUser(user), accessToken });
});

/**
 * `POST /api/v1/auth/logout` — revoke the stored refresh token and clear the
 * cookie. Idempotent: succeeds even without a valid session.
 * @type {import("express").RequestHandler}
 */
export const logout = asyncHandler(async (req, res) => {
  const token = readRefreshCookie(req);

  if (token) {
    try {
      const { id } = verifyRefreshToken(token);
      const user = await findUserByIdWithRefreshToken(id);
      if (user && user.refreshToken === token) {
        await clearRefreshToken(user._id);
      }
    } catch {
      // An invalid or expired cookie has nothing to revoke; still clear it below.
    }
  }

  res.clearCookie(REFRESH_COOKIE, clearCookieOptions);
  sendSuccess(res, 200, "Logged out", null);
});

/**
 * `GET /api/v1/auth/me` — return the authenticated user.
 * Requires `authenticate` middleware.
 * @type {import("express").RequestHandler}
 */
export const me = asyncHandler(async (req, res) => {
  const user = /** @type {UserDocument} */ (
    /** @type {import("../types/api.js").AuthenticatedRequest} */ (req).user
  );
  sendSuccess(res, 200, "Current user", { user: toPublicUser(user) });
});
