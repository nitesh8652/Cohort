/**
 * Operational (expected) HTTP error, rendered by the central error middleware.
 */
export class AppError extends Error {
  /**
   * @param {number} statusCode HTTP status code.
   * @param {string} message Client-safe message.
   * @param {import("../types/api.js").ApiFieldError[]} [errors=[]] Field-level errors.
   * @param {string} [code] Lets the client react to this error in particular.
   */
  constructor(statusCode, message, errors = [], code) {
    super(message);
    this.name = "AppError";
    /** @type {number} */
    this.statusCode = statusCode;
    /** @type {import("../types/api.js").ApiFieldError[]} */
    this.errors = errors;
    /** @type {string | undefined} */
    this.code = code;
    /** @type {boolean} */
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }
}
