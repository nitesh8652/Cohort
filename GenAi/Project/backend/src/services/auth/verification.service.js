import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import {
  claimVerificationAttempt,
  findUserWithVerification,
  markEmailVerified,
  markVerificationEmailFailed,
  saveVerificationCode,
} from "../../DAO/user.dao.js";
import { AppError } from "../../utils/AppError.js";
import { mailer } from "../email/mail.service.js";

/**
 * Email verification with a 6-digit code. Only a keyed hash of the code is
 * stored, and each code allows a few guesses, counted atomically so parallel
 * requests can't try more.
 * @typedef {import("../../types/user.js").UserDocument} UserDocument
 */

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 60 * 1000;

/** Accounts from before verification have no flag, and count as verified. */
export const isEmailVerified = (user) => user.emailVerified !== false;

const hashCode = (userId, code) => createHmac("sha256", env.ACCESS_TOKEN_SECRET).update(`email-code:${userId}:${code}`).digest();

const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function verificationEmail(user, code) {
  const minutes = CODE_TTL_MS / 60000;
  return {
    to: user.email,
    subject: `${code} is your talkin verification code`,
    text: `Hi ${user.name},\n\nYour talkin verification code is ${code}. It expires in ${minutes} minutes.\n\nIf you didn't create a talkin account, you can ignore this email.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;color:#222">
  <p>Hi ${escapeHtml(user.name)},</p>
  <p>Your talkin verification code is:</p>
  <p style="font-size:32px;font-weight:600;letter-spacing:8px;margin:24px 0">${code}</p>
  <p>It expires in ${minutes} minutes.</p>
  <p style="color:#777;font-size:13px">If you didn't create a talkin account, you can ignore this email.</p>
</div>`,
  };
}

/**
 * Make a new code, replacing any earlier one, and email it.
 * @param {UserDocument} user
 * @returns {Promise<boolean>} Whether the email was sent. If not, a new code can be asked for at once.
 */
export async function sendVerificationCode(user) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = Date.now();
  await saveVerificationCode(user._id, {
    codeHash: hashCode(user.id, code).toString("hex"),
    expiresAt: new Date(now + CODE_TTL_MS),
    attempts: 0,
    sentAt: new Date(now),
  });
  try {
    await mailer.send(verificationEmail(user, code));
    return true;
  } catch (error) {
    console.error("[mail] verification email failed:", error?.message ?? error);
    await markVerificationEmailFailed(user._id);
    return false;
  }
}

/**
 * Send a new code, at most once a minute.
 * @param {UserDocument} user
 * @returns {Promise<boolean>} Whether the email was sent.
 * @throws {AppError} 400 when already verified, 429 when asked again too soon.
 */
export async function resendVerificationCode(user) {
  const stored = await findUserWithVerification(user._id);
  if (!stored || isEmailVerified(stored)) throw new AppError(400, "Your email is already verified");

  const sentAt = stored.emailVerification?.sentAt?.getTime();
  const wait = sentAt ? Math.ceil((sentAt + RESEND_COOLDOWN_MS - Date.now()) / 1000) : 0;
  if (wait > 0) throw new AppError(429, `Please wait ${wait} second${wait === 1 ? "" : "s"} before asking for a new code.`);

  return sendVerificationCode(stored);
}

/**
 * Check a code and, if it's right, mark the email verified.
 * @param {UserDocument} user
 * @param {string} code Six digits.
 * @returns {Promise<UserDocument>} The updated user.
 * @throws {AppError} 400 when wrong or expired, 429 after too many wrong codes.
 */
export async function verifyEmailCode(user, code) {
  if (isEmailVerified(user)) return user;

  const claimed = await claimVerificationAttempt(user._id, MAX_ATTEMPTS);
  if (!claimed) {
    const stored = await findUserWithVerification(user._id);
    if (stored?.emailVerification?.codeHash && stored.emailVerification.attempts >= MAX_ATTEMPTS) {
      throw new AppError(429, "Too many wrong codes. Please ask for a new code.");
    }
    throw new AppError(400, "This code has expired. Please ask for a new code.");
  }

  const { codeHash, expiresAt, attempts } = claimed.emailVerification;
  if (!codeHash || expiresAt.getTime() < Date.now()) {
    throw new AppError(400, "This code has expired. Please ask for a new code.");
  }
  if (!timingSafeEqual(Buffer.from(codeHash, "hex"), hashCode(user.id, code))) {
    const left = MAX_ATTEMPTS - attempts;
    throw new AppError(400, left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "That code isn't right. Please ask for a new code.", [
      { field: "code", message: "Wrong code" },
    ]);
  }
  return markEmailVerified(user._id);
}
