import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

/**
 * @typedef {import("../types/api.js").ApiError} ApiError
 * @typedef {import("../types/api.js").ApiFieldError} ApiFieldError
 */

/**
 * Map any thrown value to a status code, message and field errors.
 * @param {unknown} err The thrown value.
 * @returns {{ statusCode: number, message: string, errors: ApiFieldError[], code?: string, known: boolean }}
 */
function classify(err) {
  if (err instanceof AppError) {
    return { statusCode: err.statusCode, message: err.message, errors: err.errors, code: err.code, known: true };
  }

  const anyErr = /** @type {any} */ (err);

  if (anyErr?.code === 11000) {
    const field = Object.keys(anyErr.keyValue ?? anyErr.keyPattern ?? {})[0] ?? "field";
    return {
      statusCode: 409,
      message: "Duplicate value",
      errors: [{ field, message: `An account with this ${field} already exists` }],
      known: true,
    };
  }

  if (err instanceof mongoose.Error.CastError) {
    return {
      statusCode: 400,
      message: "Invalid value",
      errors: [{ field: err.path, message: `Invalid ${err.path}` }],
      known: true,
    };
  }

  // TokenExpiredError extends JsonWebTokenError, so check it first.
  if (err instanceof jwt.TokenExpiredError) {
    return { statusCode: 401, message: "Token expired", errors: [], known: true };
  }
  if (err instanceof jwt.JsonWebTokenError) {
    return { statusCode: 401, message: "Invalid token", errors: [], known: true };
  }

  // Malformed JSON body from express.json().
  if (anyErr?.type === "entity.parse.failed") {
    return { statusCode: 400, message: "Malformed JSON body", errors: [], known: true };
  }

  // Body over the express.json() size limit.
  if (anyErr?.type === "entity.too.large") {
    return { statusCode: 413, message: "Your message is too long. Please shorten it.", errors: [], known: true };
  }

  return { statusCode: 500, message: "Internal server error", errors: [], known: false };
}

/**
 * Central error handler — the only code that writes failure responses.
 * Must be registered last.
 * @param {unknown} err The error forwarded by `next(err)` or thrown in a handler.
 * @param {import("express").Request} req Express request.
 * @param {import("express").Response} res Express response.
 * @param {import("express").NextFunction} next Next middleware.
 * @returns {void}
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }

  const { statusCode, message, errors, code, known } = classify(err);

  if (!known) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  /** @type {ApiError} */
  const body = { success: false, message, errors, ...(code && { code }) };

  if (env.NODE_ENV !== "production" && err instanceof Error && err.stack) {
    body.stack = err.stack;
  }

  res.status(statusCode).json(body);
}
