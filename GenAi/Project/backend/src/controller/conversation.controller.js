import { env } from "../config/env.js";
import { createAgent } from "langchain";
import { AppError } from "../utils/AppError.js";
import model from "../services/ai/main.service.js";
import { HumanMessage, AIMessage } from "langchain";
import { MCPAdapter } from '@langchain/mcp-adapters'
import { sendSuccess } from "../utils/apiResponse.js";
import { createConversation } from "../DAO/conversation.dao.js";
import { generateTitle } from "../services/ai/ai.title.service.js";
import { addMessage, getMessagesAfter, getMessagesByConversation } from '../DAO/message.dao.js'
import { setUserContext } from '../services/ai/memory.tool.js'
import { calculator } from '../services/ai/calculator.tool.js'
import { memoryPrompt } from '../services/ai/memory.prompt.js'
import { memoryGuard } from '../services/ai/memory.guard.js'
import { recallFromOtherChats, rememberMessages } from '../services/ai/recall.service.js'
import { getSummaries, updateSummary } from '../services/ai/summary.service.js'
import { deleteConversation, findConversationByIdForUser, listConversationsByUser, updateConversationTitle } from "../DAO/conversation.dao.js";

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
    // "ignore" would return no tools and never try the server again.
    onConnectionError: "throw",
})

/** Longest a message waits for web search to connect before going ahead without it. */
const TOOLS_WAIT_MS = 5000

const buildAgent = (tools) => createAgent({
    model,
    tools: [setUserContext, calculator, ...tools],
    middleware: [memoryPrompt, memoryGuard],
    systemPrompt: "Your name is TalkIn, and you have been created by Nitesh. Use the calculator tool for every calculation instead of working it out yourself, and report its result accurately."
})

/** Used while Tavily can't be reached, so chat still works without web search. */
const agentWithoutSearch = buildAgent([])

let agentPromise = null

/**
 * Build the agent once and reuse it. If the Tavily tools can't be loaded, this
 * gives the agent without web search and the next call tries again.
 */
function loadAgent() {
    agentPromise ??= adapter.listTools()
        .then(buildAgent)
        .catch(error => {
            agentPromise = null
            console.error("[agent] no web search:", error?.message ?? error)
            return agentWithoutSearch
        })
    return agentPromise
}

/** The agent for one message. A slow connection carries on in the background for later messages. */
async function getAgent() {
    let timer
    const timeout = new Promise(resolve => {
        timer = setTimeout(resolve, TOOLS_WAIT_MS, agentWithoutSearch)
    })
    try {
        return await Promise.race([loadAgent(), timeout])
    } finally {
        clearTimeout(timer)
    }
}

// Warm up in the background so the first message doesn't wait for it.
loadAgent()

export async function handleMessage(req, res, next) {

    const { content, conversation: conversationId } = req.body
    const user = req.user

    // The client disconnects when the user presses Stop (or leaves the chat):
    // abort the model too, instead of generating a reply nobody is reading.
    const abort = new AbortController()
    res.on("close", () => {
        if (!res.writableFinished) abort.abort()
    })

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

    // Older messages are covered by the summaries; only the rest are sent in full.
    const [history, recalled] = await Promise.all([
        getMessagesAfter(conversation.id, conversation.summarizedCount),
        recallFromOtherChats(user.id, conversation.id, content)
    ])
    const messages = history.map(msg => {
        if (msg.role === 'user') {
            return new HumanMessage(msg.content)

        } else if (msg.role === 'assistant') {
            return new AIMessage(msg.content)
        }

        return null
    }).filter(Boolean)

    const summaries = getSummaries(conversation)
    if (summaries.length > 0) {
        messages.unshift(new HumanMessage(`Summary of the earlier part of this conversation, oldest first, for context only. If parts disagree, the later one is right.\n\n${summaries.join("\n\n")}`))
    }

    if (recalled) messages.unshift(new HumanMessage(recalled))

    messages.push(new HumanMessage(content))

    // Open the agent stream (and read its first chunk) before answering, so a
    // model error can still be sent as a normal JSON error response.
    let opened
    try {
        opened = await openAgentStream(messages, user.id, conversation.id, abort.signal)
        abort.signal.throwIfAborted()
    } catch (error) {
        if (abort.signal.aborted) {
            // Stopped before the reply began: keep nothing, as if never sent.
            if (!conversationId) await deleteConversation(conversation._id, user.id)
            return
        }
        console.error("[handleMessage] model failed to start:", error?.message ?? error)
        if (!conversationId) await deleteConversation(conversation._id, user.id)
        return next(new AppError(502, "The AI model failed to respond. Please try again."))
    }

    const { iterator, first } = opened

    // Saved only now, so a failed attempt leaves no orphan message behind.
    const userMessage = await addMessage(conversation._id, "user", content)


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
    let failure = null
    try {
        for (let step = first; !step.done; step = await iterator.next()) {
            const [chunk] = step.value
            // Tool results are streamed too; only the assistant's text is shown.
            if (chunk.getType() !== "ai" || !chunk.text) continue
            reply += chunk.text
            res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
        }
    } catch (error) {
        // When stopped by the user there is nobody to report to; the part
        // written so far is still saved below.
        if (!abort.signal.aborted) {
            console.error("[handleMessage] model failed mid-stream:", error?.message ?? error)
            failure = "The AI model stopped responding. Please try again."
        }
    }

    // Save before ending the response, so that once the client sees the reply
    // as finished, a reload or a follow-up message is sure to find it.
    let current = null
    const saved = [userMessage]
    try {
        // The conversation may have been deleted while the reply was streaming.
        current = await findConversationByIdForUser(conversation._id, user.id)
        if (current && reply) saved.push(await addMessage(conversation._id, "assistant", reply))
    } catch (error) {
        current = null
        console.error("[handleMessage] failed to save the reply:", error?.message ?? error)
        failure ??= "This reply could not be saved. Copy it if you need it."
    }

    // Headers are already sent: report a failure as a stream event.
    if (failure) res.write(`data: ${JSON.stringify({ error: failure })}\n\n`);
    res.end()

    if (!current) return

    // Runs after the reply is sent, so the user never waits for it.
    await Promise.all([rememberMessages(saved, current), updateSummary(current)])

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
 * @param {string} conversationId Lets the memory guard check this conversation.
 * @param {AbortSignal} signal Stops the model and any running tool.
 */
async function openAgentStream(messages, userId, conversationId, signal) {
    for (let attempt = 1; ; attempt++) {
        try {
            const agent = await getAgent()
            const stream = await agent.stream({ messages },
                {
                    streamMode: "messages",
                    signal,
                    configurable: {
                        userId,
                        conversationId
                    }
                })
            const iterator = stream[Symbol.asyncIterator]()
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

export async function renameConversation(req, res, next) {
    const conversation = await updateConversationTitle(req.params.conversationId, req.user.id, req.body.title)
    if (!conversation) {
        return next(new AppError(404, 'Conversation not found'))
    }
    return sendSuccess(res, 200, 'Conversation Renamed Successfully', { title: conversation.title })
}

export async function removeConversation(req, res, next) {
    const deleted = await deleteConversation(req.params.conversationId, req.user.id)
    if (!deleted) {
        return next(new AppError(404, 'Conversation not found'))
    }
    return sendSuccess(res, 200, 'Conversation Deleted Successfully')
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

