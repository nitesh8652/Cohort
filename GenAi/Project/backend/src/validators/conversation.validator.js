import { body, param } from "express-validator";
import { chatModels } from "../services/ai/main.service.js";
import { MAX_DOCUMENTS } from "../services/document/attachment.service.js";

/** Longest message a user can send. The composer enforces the same limit. */
const MAX_MESSAGE_WORDS = 4000;

/**
 * Validation chain for `POST /conversation`.
 * - content: required, non-empty string (trimmed), at most MAX_MESSAGE_WORDS words
 * - conversation: optional, must be a valid MongoDB ObjectId of a Conversation
 * - model: optional, id of one of the models offered by `GET /conversation/models`
 * - documents: optional, ids of uploaded documents to attach to the chat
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
  body("model")
    .optional()
    .isString().withMessage("This model is not available").bail()
    .isIn(chatModels.map(({ id }) => id)).withMessage("This model is not available"),
  body("documents")
    .optional()
    .isArray({ max: MAX_DOCUMENTS }).withMessage(`A chat can have at most ${MAX_DOCUMENTS} files`),
  body("documents.*").isString().isMongoId().withMessage("Document must be a valid id"),
];

/**
 * Validation chain for `POST /conversation/approvals/:approvalId`.
 * @type {import("express-validator").ValidationChain[]}
 */
export const approvalValidator = [
  param("approvalId").isUUID().withMessage("Approval must be a valid id"),
  body("allow").isBoolean({ strict: true }).withMessage("Allow must be true or false"),
];

/**
 * Validation chain for `GET /conversation/:conversationId/documents`.
 * @type {import("express-validator").ValidationChain[]}
 */
export const conversationIdValidator = [
  param("conversationId").isMongoId().withMessage("Conversation must be a valid id"),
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
