import { Router } from "express";
import { login, logout, me, refresh, register, resendVerification, verifyEmail } from "../controller/auth.controller.js";
import { authenticateUnverified } from "../middleware/auth.middleware.js";
import { loginRateLimit, registerRateLimit, resendVerificationRateLimit } from "../middleware/rateLimit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { loginValidator, registerValidator, verifyEmailValidator } from "../validators/auth.validator.js";

/**
 * Authentication routes, mounted at `/api/v1/auth`.
 * - `POST /register` — create an account
 * - `POST /login`    — sign in
 * - `POST /refresh`  — rotate tokens using the refresh cookie
 * - `POST /logout`   — revoke the session
 * - `GET  /me`       — current user (Bearer access token required)
 * - `POST /verify-email`        — check the emailed code (Bearer access token required)
 * - `POST /resend-verification` — email a new code (Bearer access token required)
 *
 * These three work before the email is verified; every other route needs it.
 */
const router = Router();

router.post("/register", registerValidator, validate, registerRateLimit, register);
router.post("/login", loginValidator, validate, loginRateLimit, login);
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", authenticateUnverified, me);
router.post("/verify-email", authenticateUnverified, verifyEmailValidator, validate, verifyEmail);
router.post("/resend-verification", authenticateUnverified, resendVerificationRateLimit, resendVerification);

export default router;
