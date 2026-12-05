import { body } from "express-validator";

/**
 * Validation chain for `POST /conversation`.
 * - content: required, non-empty string (trimmed)
 * - conversation: optional, must be a valid MongoDB ObjectId of a Conversation
 * @type {import("express-validator").ValidationChain[]}
 */
export const sendMessageValidator = [
  body("content")
    .isString().withMessage("Content is required").bail()
    .trim()
    .notEmpty().withMessage("Content is required"),
  body("conversation")
    .optional({ values: "falsy" })
    .isMongoId().withMessage("Conversation must be a valid id"),
];
