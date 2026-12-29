/**
 * Shared API response envelope types (JSDoc). Every response is exactly one
 * of `ApiSuccess` or `ApiError`.
 */

/**
 * @typedef {Object} ApiFieldError
 * @property {string} field   Request field the error refers to.
 * @property {string} message Human-readable explanation.
 */

/**
 * @template [T=unknown]
 * @typedef {Object} ApiSuccess
 * @property {true} success
 * @property {string} message
 * @property {T} data        Always present; `{}` or `null` when there is no payload.
 */

/**
 * @typedef {Object} ApiError
 * @property {false} success
 * @property {string} message
 * @property {ApiFieldError[]} errors Always present; `[]` when not field-specific.
 * @property {string} [code]          Names an error the client handles in its own way, such as `MODEL_LIMIT`.
 * @property {string} [stack]         Only outside production.
 */

/**
 * Authenticated request: `req.user` is assigned by middleware/auth.middleware.js.
 * (JavaScript stand-in for the `express.d.ts` Request augmentation.)
 * @typedef {import("express").Request & { user?: import("./user.js").UserDocument }} AuthenticatedRequest
 */

export {};
