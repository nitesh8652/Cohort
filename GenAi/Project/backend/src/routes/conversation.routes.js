import { Router } from 'express'
import { sendMessageValidator } from '../validators/conversation.validator.js'
const router = Router()

router.post("/", requireAuth, sendMessageValidator, validate)

export default router