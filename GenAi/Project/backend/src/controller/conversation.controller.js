import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { generateTitle } from "../services/ai/ai.title.service.js";
import { createConversation } from "../services/conversation.service.js";
import { findConversationByIdForUser } from "../DAO/conversation.dao.js";
import model from "../services/ai/main.service.js";
import getMessagesByConversation from "../services/message.service.js";
import { HumanMessage, AIMessage } from "langchain";

export async function handleMessage(req, res, next) {
    const { content, conversation: conversationId } = req.body
    const user = req.user

    let conversation = null

    if (!conversationId) {
        const { title } = await generateTitle(content)
        conversation = await createConversation({ user: user.id, title })
    } else {
        conversation = await findConversationByIdForUser(conversationId, user.id)
        if (!conversation) {
            return next(new AppError(404, 'Conversation not found'))
        }
    }

    const messages = (await findMessagesByConversation(conversation.id)).map(msg => {
        if (msg.role === 'user') {
            return new HumanMessage(msg.content)

        } else if (msg.role === 'assistant') {
            return new AIMessage(msg.content)
        }

        return null
    }).filter(Boolean)

    messages.push(new HumanMessage(content))

    const stream = await model.stream(messages)

    let aiChunk = null
    for await (const chunk of stream) {
        if (aiChunk == null) {
            aiChunk = chunk
        } else {
            aiChunk = aiChunk.concat(chunk)
        }
    }

}


