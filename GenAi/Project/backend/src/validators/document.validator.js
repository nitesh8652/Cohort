import { param } from "express-validator";

/**
 * Validation chain for the `/documents/:documentId` routes.
 * @type {import("express-validator").ValidationChain[]}
 */
export const documentIdValidator = [param("documentId").isMongoId().withMessage("Document must be a valid id")];
