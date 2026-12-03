import { validationResult } from "express-validator";
import { AppError } from "../utils/AppError.js";

/**
 * Turn express-validator results into a 422 `AppError`. Place after a
 * validator chain in a route definition.
 * @param {import("express").Request} req Express request.
 * @param {import("express").Response} _res Express response (unused).
 * @param {import("express").NextFunction} next Next middleware.
 * @returns {void}
 * @throws {AppError} 422 with `{ field, message }` errors when validation fails.
 */
export function validate(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  /** @type {import("../types/api.js").ApiFieldError[]} */
  const fieldErrors = result.array({ onlyFirstError: true }).map((err) => ({
    field: err.type === "field" ? err.path : err.type,
    message: String(err.msg),
  }));

  throw new AppError(422, "Validation failed", fieldErrors);
}
