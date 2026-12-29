import { Router } from 'express'
import { approvalValidator, conversationIdValidator, deleteConversationValidator, renameConversationValidator, sendMessageValidator } from '../validators/conversation.validator.js'
import { authenticate } from '../middleware/auth.middleware.js'
import { validate } from '../middleware/validate.middleware.js'
import { messageRateLimit } from '../middleware/rateLimit.middleware.js'
import {answerQuestion, handleMessage, getAllConversation, getConversationDocuments, getModels, getMessagesByConversations, removeConversation, renameConversation} from '../controller/conversation.controller.js'


const router = Router()

router.post("/", authenticate, sendMessageValidator, validate, messageRateLimit, handleMessage)

router.post('/approvals/:approvalId', authenticate, approvalValidator, validate, answerQuestion)

router.get('/', authenticate, getAllConversation)

router.get('/models', authenticate, getModels)

router.get('/messages/:conversationId', authenticate, getMessagesByConversations)

router.get('/:conversationId/documents', authenticate, conversationIdValidator, validate, getConversationDocuments)

router.patch('/:conversationId', authenticate, renameConversationValidator, validate, renameConversation)

router.delete('/:conversationId', authenticate, deleteConversationValidator, validate, removeConversation)


export default router