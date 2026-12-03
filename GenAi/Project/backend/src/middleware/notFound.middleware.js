import { AppError } from "../utils/AppError.js";

/**
 * Catch-all for unmatched routes.
 * @param {import("express").Request} _req Express request (unused).
 * @param {import("express").Response} _res Express response (unused).
 * @param {import("express").NextFunction} _next Next middleware (unused).
 * @returns {never}
 * @throws {AppError} 404 "Route not found".
 */
export function notFound(_req, _res, _next) {
  throw new AppError(404, "Route not found");
}
