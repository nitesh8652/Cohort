/**
 * Wrap an async route handler or middleware so rejected promises are passed to
 * `next`, reaching the central error middleware.
 * @param {(req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => unknown | Promise<unknown>} handler
 * @returns {import("express").RequestHandler} An Express request handler.
 */
export function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}
