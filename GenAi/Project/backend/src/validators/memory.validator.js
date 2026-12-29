import { body, param } from "express-validator";
import { MAX_FACT_LENGTH } from "../models/fact.model.js";

/** @type {import("express-validator").ValidationChain[]} */
export const factIdValidator = [param("factId").isMongoId().withMessage("Fact must be a valid id")];

/**
 * Validation chain for the text of a fact, at most MAX_FACT_LENGTH characters.
 * @type {import("express-validator").ValidationChain[]}
 */
export const factTextValidator = [
  body("text")
    .isString().withMessage("Text is required").bail()
    .trim()
    .notEmpty().withMessage("Text is required").bail()
    .isLength({ max: MAX_FACT_LENGTH }).withMessage(`A fact can have at most ${MAX_FACT_LENGTH} characters`),
];
