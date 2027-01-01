import { Router } from "express";
import { database } from "../config/db.js";
import { sendSuccess } from "../utils/apiResponse.js";

/**
 * `GET /api/v1/health` — whether the server and its database are up. Public,
 * for Render's health check and the keep-alive requests (services/keepAlive.service.js).
 */
const router = Router();

router.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (database.isConnected()) {
    return sendSuccess(res, 200, "OK", { status: "ok", database: "connected", uptime: Math.round(process.uptime()) });
  }
  // Same shape as other failures, plus the details a monitor looks for.
  return res.status(503).json({
    success: false,
    message: "Database unavailable",
    errors: [],
    data: { status: "degraded", database: "disconnected" },
  });
});

export default router;
