import { Router } from 'express'
import { deleteConversationValidator, renameConversationValidator, sendMessageValidator } from '../validators/conversation.validator.js'
import { authenticate } from '../middleware/auth.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { messageRateLimit } from '../middleware/rateLimit.middleware.js'
import {handleMessage, getAllConversation, getMessagesByConversations, removeConversation, renameConversation} from '../controller/conversation.controller.js'


const router = Router()

router.post("/", authenticate, sendMessageValidator, validate, messageRateLimit, handleMessage)

router.get('/', authenticate, getAllConversation)

router.get('/messages/:conversationId', authenticate, getMessagesByConversations)

router.patch('/:conversationId', authenticate, renameConversationValidator, validate, renameConversation)

router.delete('/:conversationId', authenticate, deleteConversationValidator, validate, removeConversation)


export default router