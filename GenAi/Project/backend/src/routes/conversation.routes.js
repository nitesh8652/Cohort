import { Router } from 'express'
import { sendMessageValidator } from '../validators/conversation.validator.js'
import { authenticate } from '../middleware/auth.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import {handleMessage, getAllConversation, getMessagesByConversations} from '../controller/conversation.controller.js'


const router = Router()

router.post("/", authenticate, sendMessageValidator, validate, handleMessage)

router.get('/', authenticate, getAllConversation)

router.get('/messages/:conversationId', authenticate, getMessagesByConversations)


export default router