import { env } from "../config/env.js";
import { createAgent } from "langchain";
import { AppError } from "../utils/AppError.js";
import model from "../services/ai/main.service.js";
import { HumanMessage, AIMessage } from "langchain";
import { MCPAdapter } from '@langchain/mcp-adapters'
import { sendSuccess } from "../utils/apiResponse.js";
import { createConversation } from "../DAO/conversation.dao.js";
import { generateTitle } from "../services/ai/ai.title.service.js";
import { addMessage, getMessagesByConversation } from '../DAO/message.dao.js'
import { getUserContext, setUserContext } from '../services/ai/memory.tool.js'
import { deleteConversation, findConversationByIdForUser, listConversationsByUser } from "../DAO/conversation.dao.js";

const adapter = new MCPAdapter({
    servers: {
        tavily: {
            url: "https://mcp.tavily.com/mcp/",
            transport: "http",
            headers: {
                Authorization: `Bearer ${env.TAVILY_KEY}`
            },

        },
    },
    prefixToolNameWithServerName: false,
    onConnectionError: "ignore",
})

let agentPromise = null

/**
 * Build the agent once and reuse it. Loading the Tavily tools is a network
 * call, so it must not block the server from starting.
 */
function getAgent() {
    agentPromise ??= adapter.listTools()
        .then(tools => createAgent({
            model,
            tools: [setUserContext, getUserContext, ...tools],
            systemPrompt: "Your name is TalkIn, and you have been created by Nitesh."
        }))
        .catch(error => {
            agentPromise = null // let the next message try again
            throw error
        })
    return agentPromise
}

// Warm up in the background so the first message doesn't wait for it.
getAgent().catch(error => console.error("[agent] failed to load tools:", error?.message ?? error))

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

    // Open the agent stream (and read its first chunk) before answering, so a
    // model error can still be sent as a normal JSON error response.
    let opened
    try {
        opened = await openAgentStream(messages, user.id)
    } catch (error) {
        console.error("[handleMessage] model failed to start:", error?.message ?? error)
        if (!conversationId) await deleteConversation(conversation._id, user.id)
        return next(new AppError(502, "The AI model failed to respond. Please try again."))
    }

    const { iterator, first } = opened

    // Saved only now, so a failed attempt leaves no orphan message behind.
    await addMessage(conversation._id, "user", content)


    //_________SET HEADERS________

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('connection', "keep-alive")

    //SERVER SENT EVENTS

    res.write(`data: ${JSON.stringify({
        conversationId: conversation.id,
        title: conversation.title
    })}\n\n`);


    let reply = ""
    try {
        for (let step = first; !step.done; step = await iterator.next()) {
            const [chunk] = step.value
            // Tool results are streamed too; only the assistant's text is shown.
            if (chunk.getType() !== "ai" || !chunk.text) continue
            reply += chunk.text
            res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
        }
    } catch (error) {
        // Headers are already sent: report the failure as a stream event.
        console.error("[handleMessage] model failed mid-stream:", error?.message ?? error)
        res.write(`data: ${JSON.stringify({ error: "The AI model stopped responding. Please try again." })}\n\n`);
    }
    res.end()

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
 * Start streaming the agent's reply and wait for its first chunk, retrying
 * once on a retryable error.
 * @param {import("langchain").BaseMessage[]} messages
 * @param {string} userId Passed to the memory tools through the run config.
 */
async function openAgentStream(messages, userId) {
    for (let attempt = 1; ; attempt++) {
        try {
            const agent = await getAgent()
            const stream = await agent.stream({ messages },
                {
                    streamMode: "messages",
                    configurable: {
                        userId
                    }
                })
            const iterator = stream[Symbol.asyncIterator]()
            const first = await iterator.next()
            return { iterator, first }
        } catch (error) {
                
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

