import { param } from "express-validator";

/**
 * Validation chain for `GET /documents/:documentId`.
 * @type {import("express-validator").ValidationChain[]}
 */
export const documentIdValidator = [param("documentId").isMongoId().withMessage("Document must be a valid id")];
