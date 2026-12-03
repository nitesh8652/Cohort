/**
 * Send a success envelope. Controllers must use this for every success response.
 * @template T
 * @param {import("express").Response} res Express response.
 * @param {number} statusCode HTTP status code.
 * @param {string} message Human-readable message.
 * @param {T} [data] Payload; defaults to `{}` so `data` is always present.
 * @returns {import("express").Response} The response, for chaining.
 */
export function sendSuccess(res, statusCode, message, data) {
  /** @type {import("../types/api.js").ApiSuccess<T | {}>} */
  const body = { success: true, message, data: data === undefined ? {} : data };
  return res.status(statusCode).json(body);
}
