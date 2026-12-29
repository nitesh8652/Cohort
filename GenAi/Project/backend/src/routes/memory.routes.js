import { Router } from "express";
import { createFact, editFact, eraseFact, getMemory, undoRemoval } from "../controller/memory.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { factIdValidator, factTextValidator } from "../validators/memory.validator.js";

/**
 * Memory routes, mounted at `/api/v1/memory`. All need a Bearer access token.
 * - `GET    /`                — all facts, and those the model removed
 * - `POST   /`                — add a fact
 * - `PATCH  /:factId`         — change its text
 * - `DELETE /:factId`         — delete it for good
 * - `POST   /:factId/restore` — bring back a fact the model removed
 */
const router = Router();

router.use(authenticate);
router.get("/", getMemory);
router.post("/", factTextValidator, validate, createFact);
router.patch("/:factId", factIdValidator, factTextValidator, validate, editFact);
router.delete("/:factId", factIdValidator, validate, eraseFact);
router.post("/:factId/restore", factIdValidator, validate, undoRemoval);

export default router;
