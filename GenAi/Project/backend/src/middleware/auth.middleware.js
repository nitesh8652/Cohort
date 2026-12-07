import { findUserById } from "../DAO/user.dao.js";
import { AppError } from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { verifyAccessToken } from "../utils/jwt.js";

/**
 * Require a valid `Authorization: Bearer <accessToken>` header and attach the
 * authenticated user to `req.user`.
 * @type {import("express").RequestHandler}
 * @throws {AppError} 401 when the header is missing or the user no longer exists.
 * @throws {import("jsonwebtoken").JsonWebTokenError} 401 (via error middleware) when the token is invalid or expired.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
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
