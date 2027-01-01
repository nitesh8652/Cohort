import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AppError } from "../utils/AppError.js";

const MINUTE_MS = 60 * 1000;

const plural = (count, unit) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** Reject with a 429 that says when to try again. */
const tooMany = (reason) => (req, _res, next) => {
  const seconds = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000));
  const wait = seconds <= 60 ? plural(seconds, "second") : plural(Math.ceil(seconds / 60), "minute");
  next(new AppError(429, `${reason} Please try again in ${wait}.`));
};

/**
 * At most 10 chat messages per minute for each user. Place after
 * `authenticate`: users are counted by account, not by IP address.
 */
export const messageRateLimit = rateLimit({
  windowMs: MINUTE_MS,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: tooMany("You're sending messages too quickly."),
});

/** At most 20 document uploads per hour for each user, as each one is embedded. Place after `authenticate`. */
export const uploadRateLimit = rateLimit({
  windowMs: 60 * MINUTE_MS,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: tooMany("You're uploading documents too quickly."),
});

/** At most 5 new verification codes per hour for each user; each is also a minute apart. Place after `authenticateUnverified`. */
export const resendVerificationRateLimit = rateLimit({
  windowMs: 60 * MINUTE_MS,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: tooMany("You've asked for too many codes."),
});

/** Count only wrong credentials, so signing in normally never uses up the limit. */
const failedLoginLimit = (options) =>
  rateLimit({
    windowMs: 15 * MINUTE_MS,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    handler: tooMany("Too many failed sign-in attempts."),
    ...options,
  });

/**
 * Failed sign-ins per 15 minutes: 20 from one IP address across all accounts,
 * and 5 from one IP address for the same account. The account is never limited
 * on its own, as that would let anyone lock its owner out. Place after
 * `validate`, which normalizes the email.
 */
export const loginRateLimit = [
  failedLoginLimit({ limit: 20 }),
  failedLoginLimit({
    limit: 5,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)} ${req.body.email.toLowerCase()}`,
  }),
];

/** At most 10 sign-up attempts per hour from one IP address. Place after `validate`, so typos don't count. */
export const registerRateLimit = rateLimit({
  windowMs: 60 * MINUTE_MS,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: tooMany("Too many sign-up attempts."),
});
