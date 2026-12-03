/**
 * Operational (expected) HTTP error, rendered by the central error middleware.
 */
export class AppError extends Error {
  /**
   * @param {number} statusCode HTTP status code.
   * @param {string} message Client-safe message.
   * @param {import("../types/api.js").ApiFieldError[]} [errors=[]] Field-level errors.
   */
  constructor(statusCode, message, errors = []) {
    super(message);
    this.name = "AppError";
    /** @type {number} */
    this.statusCode = statusCode;
    /** @type {import("../types/api.js").ApiFieldError[]} */
    this.errors = errors;
    /** @type {boolean} */
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }
}
