import { AppError } from "../utils/AppError.js";
import { generateTitle } from "../services/ai/ai.title.service.js";
import { createConversation } from "../DAO/conversation.dao.js";
import { deleteConversation, findConversationByIdForUser, listConversationsByUser } from "../DAO/conversation.dao.js";
import model from "../services/ai/main.service.js";
import { addMessage, getMessagesByConversation } from '../DAO/message.dao.js'
import { HumanMessage, AIMessage, SystemMessage } from "langchain";
import { sendSuccess } from "../utils/apiResponse.js";
import { MCPAdapter} from '@langchain/mcp-adapters'
import { createAgent } from "langchain";
import {url} from 'zod'
import { env } from "../config/env.js";

const adapter = new MCPAdapter({
    servers:{
        tavily:{
            url:env.TAVILY_KEY
        }
    }
})

const tools = await adapter.listTools()

console.log(tools)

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

    messages.unshift(new SystemMessage("Your name is TalkIn, and you have been created by Nitesh."))
    
    messages.push(new HumanMessage(content))

    // Open the model stream (and read its first chunk) before answering, so a
    // model error can still be sent as a normal JSON error response.
    let opened
    try {
        opened = await openModelStream(messages)
    } catch (error) {
        console.error("[handleMessage] model failed to start:", error?.message ?? error)
        if (!conversationId) await deleteConversation(conversation._id, user.id)
        return next(new AppError(502, "The AI model failed to respond. Please try again."))
    }
    const { iterator, first } = opened

    // Saved only now, so a failed attempt leaves no orphan message behind.
    await addMessage(conversation._id, "user", content)


    const agent = createAgent({
        model,
        tools 
    })

    const stream = await agent.stream([
        new SystemMessage("Your name is TalkIn, and you have been created by Nitesh."),
        ...messages
    ],{
        streamMode:"messages"
    })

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
    try {
        for (let step = first; !step.done; step = await iterator.next()) {
            const chunk = step.value
            aiChunk = aiChunk == null ? chunk : aiChunk.concat(chunk)
            res.write(`data: ${JSON.stringify({ chunk: chunk.content })}\n\n`);
        }
    } catch (error) {
        // Headers are already sent: report the failure as a stream event.
        console.error("[handleMessage] model failed mid-stream:", error?.message ?? error)
        res.write(`data: ${JSON.stringify({ error: "The AI model stopped responding. Please try again." })}\n\n`);
    }
    res.end()

    const reply = typeof aiChunk?.content === "string" ? aiChunk.content : ""
    if (reply) await addMessage(conversation._id, "assistant", reply)

}

/**
 * Groq sometimes rejects a reply from gpt-oss with "tool call validation
 * failed" (the model invents a tool call though none were offered).
 * Such errors are worth one retry.
 */
function isRetryableModelError(error) {
    return /tool call validation failed|failed to call a function/i.test(String(error?.message ?? ""))
}

/**
 * Start streaming the model's reply and wait for its first chunk, retrying
 * once on a retryable error.
 * @param {import("langchain").BaseMessage[]} messages
 */
async function openModelStream(messages) {
    for (let attempt = 1; ; attempt++) {
        try {
            const iterator = (await model.stream(messages))[Symbol.asyncIterator]()
            const first = await iterator.next()
            return { iterator, first }
        } catch (error) {
            if (attempt >= 2 || !isRetryableModelError(error)) throw error
        }
    }
}


export async function getAllConversation(req, res) {
    const user = req.user;

    const conversation = await listConversationsByUser(user.id, { limit: 100 })
    return sendSuccess(res, 200, 'Conversations Fetched Successfully', { conversation })
}

export async function getMessagesByConversations(req, res, next) {

    const { conversationId } = req.params
    const user = req.user

    const conversation = await findConversationByIdForUser(conversationId, user.id)

    if (!conversation) {
        return next(new AppError(404, 'conversation Not Found'))
    }

    const messages = await getMessagesByConversation(conversation.id)

    return sendSuccess(res, 200, 'Messages Fetched Successfully', { messages })

}

