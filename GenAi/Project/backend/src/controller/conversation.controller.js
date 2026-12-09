import { AppError } from "../utils/AppError.js";
import { generateTitle } from "../services/ai/ai.title.service.js";
import { createConversation } from "../DAO/conversation.dao.js";
import { findConversationByIdForUser } from "../DAO/conversation.dao.js";
import model from "../services/ai/main.service.js";
import { addMessage, getMessagesByConversation } from '../DAO/message.dao.js'
import { HumanMessage, AIMessage } from "langchain";

export async function handleMessage(req, res, next) {
    const { content, conversation: conversationId } = req.body
    const user = req.user

    let conversation = null

    if (!conversationId) {
        const { title } = await generateTitle(content)
        conversation = await createConversation(user.id, title)
    } else {
        conversation = await findConversationByIdForUser(conversationId, user.id)
        if (!conversation) {
            return next(new AppError(404, 'Conversation not found'))
        }
    }

    const messages = (await getMessagesByConversation(conversation.id)).map(msg => {
        if (msg.role === 'user') {
            return new HumanMessage(msg.content)

        } else if (msg.role === 'assistant') {
            return new AIMessage(msg.content)
        }

        return null
    }).filter(Boolean)

    messages.push(new HumanMessage(content))

    await addMessage(conversation._id, "user", content)

    const stream = await model.stream(messages)

    //_________SET HEADERS________

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('connection', "keep-alive")

    //SERVER SENT EVENTS

    res.write(`data: ${JSON.stringify({
        conversationId: conversation.id,
        title: conversation.title
    })}\n\n`);

    let aiChunk = null
    for await (const chunk of stream) {
        if (aiChunk == null) {
            aiChunk = chunk
        } else {
            aiChunk = aiChunk.concat(chunk)
        }
        res.write(`data: ${JSON.stringify({ chunk: chunk.content })}\n\n`);
    }
    res.end()

    await addMessage(conversation._id, "assistant", aiChunk.content)

} 


export async function getAllConversations(req,res,next){
    const user = req.user
}