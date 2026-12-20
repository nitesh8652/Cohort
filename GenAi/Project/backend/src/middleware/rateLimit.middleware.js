import { rateLimit } from "express-rate-limit";
import { AppError } from "../utils/AppError.js";

/**
 * At most 10 chat messages per minute for each user. Place after
 * `authenticate`: users are counted by account, not by IP address.
 */
export const messageRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  handler: (req, _res, next) => {
    const seconds = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000));
    next(new AppError(429, `You're sending messages too quickly. Please try again in ${seconds} second${seconds === 1 ? "" : "s"}.`));
  },
});
