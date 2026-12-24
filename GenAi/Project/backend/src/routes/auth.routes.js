import { Router } from "express";
import { login, logout, me, refresh, register } from "../controller/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { loginRateLimit, registerRateLimit } from "../middleware/rateLimit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { loginValidator, registerValidator } from "../validators/auth.validator.js";

/**
 * Authentication routes, mounted at `/api/v1/auth`.
 * - `POST /register` — create an account
 * - `POST /login`    — sign in
 * - `POST /refresh`  — rotate tokens using the refresh cookie
 * - `POST /logout`   — revoke the session
 * - `GET  /me`       — current user (Bearer access token required)
 */
const router = Router();

router.post("/register", registerValidator, validate, registerRateLimit, register);
router.post("/login", loginValidator, validate, loginRateLimit, login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", authenticate, me);

export default router;
