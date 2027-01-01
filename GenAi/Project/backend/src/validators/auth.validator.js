import { body } from "express-validator";

/** Keep dots in Gmail addresses so stored emails match what users typed. */
const EMAIL_NORMALIZE_OPTIONS = { gmail_remove_dots: false };

/**
 * Validation chain for `POST /auth/register`.
 * - name: trimmed, required, 2–50 characters
 * - email: required, valid, normalized
 * - password: required, 8+ characters, at least one letter and one number
 * @type {import("express-validator").ValidationChain[]}
 */
export const registerValidator = [
  body("name")
    .isString().withMessage("Name is required").bail()
    .trim()
    .notEmpty().withMessage("Name is required").bail()
    .isLength({ min: 2, max: 50 }).withMessage("Name must be between 2 and 50 characters"),
  body("email")
    .isString().withMessage("Email is required").bail()
    .trim()
    .notEmpty().withMessage("Email is required").bail()
    .isEmail().withMessage("Enter a valid email address").bail()
    .normalizeEmail(EMAIL_NORMALIZE_OPTIONS),
  body("password")
    .isString().withMessage("Password is required").bail()
    .notEmpty().withMessage("Password is required").bail()
    .isLength({ min: 8 }).withMessage("Password must be at least 8 characters").bail()
    .matches(/[A-Za-z]/).withMessage("Password must contain at least one letter").bail()
    .matches(/\d/).withMessage("Password must contain at least one number"),
];

const LOGIN_MESSAGE = "Enter a valid email and password";

/**
 * Validation chain for `POST /auth/login`. Uses one shared message so the
 * response does not disclose which credential was rejected.
 * @type {import("express-validator").ValidationChain[]}
 */
/** Validation chain for `POST /auth/verify-email`: a 6-digit code. */
export const verifyEmailValidator = [
  body("code")
    .isString().withMessage("Code is required").bail()
    .trim()
    .matches(/^\d{6}$/).withMessage("Enter the 6-digit code from the email"),
];

export const loginValidator = [
  body("email")
    .isString().withMessage(LOGIN_MESSAGE).bail()
    .trim()
    .isEmail().withMessage(LOGIN_MESSAGE).bail()
    .normalizeEmail(EMAIL_NORMALIZE_OPTIONS),
  body("password").isString().withMessage(LOGIN_MESSAGE).bail().notEmpty().withMessage(LOGIN_MESSAGE),
];
