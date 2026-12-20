import { body, param } from "express-validator";

/** Longest message a user can send. The composer enforces the same limit. */
const MAX_MESSAGE_WORDS = 4000;

/**
 * Validation chain for `POST /conversation`.
 * - content: required, non-empty string (trimmed), at most MAX_MESSAGE_WORDS words
 * - conversation: optional, must be a valid MongoDB ObjectId of a Conversation
 * @type {import("express-validator").ValidationChain[]}
 */
export const sendMessageValidator = [
  body("content")
    .isString().withMessage("Content is required").bail()
    .trim()
    .notEmpty().withMessage("Content is required").bail()
    .custom((content) => content.split(/\s+/).length <= MAX_MESSAGE_WORDS)
    .withMessage(`Message must be at most ${MAX_MESSAGE_WORDS} words`),
  body("conversation")
    .optional({ values: "falsy" })
    .isMongoId().withMessage("Conversation must be a valid id"),
];

/**
 * Validation chain for `PATCH /conversation/:conversationId`.
 * @type {import("express-validator").ValidationChain[]}
 */
export const renameConversationValidator = [
  param("conversationId").isMongoId().withMessage("Conversation must be a valid id"),
  body("title")
    .isString().withMessage("Title is required").bail()
    .trim()
    .notEmpty().withMessage("Title is required").bail()
    .isLength({ max: 100 }).withMessage("Title must be at most 100 characters"),
];

/**
 * Validation chain for `DELETE /conversation/:conversationId`.
 * @type {import("express-validator").ValidationChain[]}
 */
export const deleteConversationValidator = [
  param("conversationId").isMongoId().withMessage("Conversation must be a valid id"),
];
