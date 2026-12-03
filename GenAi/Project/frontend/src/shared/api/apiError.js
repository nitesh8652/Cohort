/**
 * @typedef {Object} NormalizedApiError
 * @property {number | null} status       HTTP status, or null for network failures.
 * @property {string} message             Message safe to show the user.
 * @property {Record<string, string>} fieldErrors Field name → message.
 */

/**
 * Convert an Axios error carrying the backend's `{ success: false, message, errors }`
 * envelope into a shape the UI can render directly.
 * @param {unknown} error
 * @returns {NormalizedApiError}
 */
export function toApiError(error) {
  const err = /** @type {any} */ (error);
  const response = err?.response;

  if (!response) {
    return {
      status: null,
      message: "Can't reach downbot right now. Check your connection and try again.",
      fieldErrors: {},
    };
  }

  const body = response.data ?? {};
  const fieldErrors = {};
  for (const item of Array.isArray(body.errors) ? body.errors : []) {
    if (item?.field && !fieldErrors[item.field]) fieldErrors[item.field] = item.message;
  }

  return {
    status: response.status,
    message: typeof body.message === "string" ? body.message : "Something went wrong. Please try again.",
    fieldErrors,
  };
}
