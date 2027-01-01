import { findUserById } from "../DAO/user.dao.js";
import { isEmailVerified } from "../services/auth/verification.service.js";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { verifyAccessToken } from "../utils/jwt.js";

/**
 * Require a valid `Authorization: Bearer <accessToken>` header and attach the
 * authenticated user to `req.user`, whether or not their email is verified.
 * Only for what verifying needs; everything else uses `authenticate`.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 401 when the header is missing or the user no longer exists.
 * @throws {import("jsonwebtoken").JsonWebTokenError} 401 (via error middleware) when the token is invalid or expired.
 */
export const authenticateUnverified = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new AppError(401, "Authentication required");
  }

  const payload = verifyAccessToken(token);
   const user = await findUserById(payload.id);

  if (!user) {
    throw new AppError(401, "Authentication required");
  }

  /** @type {import("../types/api.js").AuthenticatedRequest} */ (req).user = user;
  next();
});

/**
 * Like `authenticateUnverified`, but also requires a verified email. The
 * default, so a new route is protected unless it says otherwise.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 403 with code `EMAIL_NOT_VERIFIED` before the email is verified.
 */
export function authenticate(req, res, next) {
  authenticateUnverified(req, res, (error) => {
    if (error) return next(error);
    if (!isEmailVerified(req.user)) {
      return next(new AppError(403, "Please verify your email address first", [], "EMAIL_NOT_VERIFIED"));
    }
    next();
  });
}
