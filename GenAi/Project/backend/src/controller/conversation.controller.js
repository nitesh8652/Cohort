import { env } from "../config/env.js";
import { createAgent } from "langchain";
import { AppError } from "../utils/AppError.js";
import { chatModels } from "../services/ai/main.service.js";
import { getUsage, isProviderLimit, MODEL_LIMIT, providerLimitMessage, reserveUsage } from "../services/ai/usage.service.js";
import { HumanMessage, AIMessage } from "langchain";
import { MCPAdapter } from '@langchain/mcp-adapters'
import { sendSuccess } from "../utils/apiResponse.js";
import { createConversation } from "../DAO/conversation.dao.js";
import { generateTitle } from "../services/ai/ai.title.service.js";
import { addMessage, getMessagesAfter, getMessagesByConversation } from '../DAO/message.dao.js'
import { memoryTools } from '../services/ai/memory.tool.js'
import { calculator } from '../services/ai/calculator.tool.js'
import { memoryPrompt } from '../services/ai/memory.prompt.js'
import { readDocumentPages, searchDocuments, withFileNote } from '../services/ai/document.tool.js'
import { createCutOffWatcher } from '../services/ai/cutOff.js'
import { trackToolStatus } from '../services/ai/toolStatus.js'
import { documentPrompt } from '../services/ai/document.prompt.js'
import { deleteDocuments, getChatDocuments } from '../services/document/attachment.service.js'
import { findDocumentsForUser } from '../DAO/document.dao.js'
import { toDocumentResponse } from './document.controller.js'
import { citedSources, withoutCitations } from '../utils/citations.js'
import { webGuard } from '../services/ai/web.guard.js'
import { createWebSearch } from '../services/ai/webSearch.tool.js'
import { answerApproval, createApprover } from '../services/ai/approval.service.js'
import { memoryGuard } from '../services/ai/memory.guard.js'
import { recallFromOtherChats, rememberMessages } from '../services/ai/recall.service.js'
import { getSummaries, updateSummary } from '../services/ai/summary.service.js'
import { attachDocuments, deleteConversation, findConversationByIdForUser, listConversationsByUser, updateConversationTitle } from "../DAO/conversation.dao.js";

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

const SYSTEM_PROMPT = `Your name is TalkIn, and you have been created by Nitesh. Use the calculator tool for every calculation instead of working it out yourself, and report its result accurately.

## Tables
The app shows Markdown tables as real tables with columns side by side.
- When the user asks for a table, columns or rows, or to show a table from a file, write one Markdown table: a header row, a |---|---| row, then one row for each item with all its values.
- "Make columns", "make column", "in columns" or "display it as a table" means: show all of the data being discussed as one such table, now. Don't ask which column or which layout.
- If that data came from a file, read the file again first and copy the rows from it. Earlier replies may have the values in the wrong order or leave some out.
- Also use one to compare things, or to list items that each have several details.
- Never write columns as separate lists one below the other, such as "Column 1: …" and then "Column 2: …", even if an earlier reply did.
- Keep the values that belong together in the same row, include every row, and leave a cell empty if it has no value.
- Put citations for a table in the sentence before or after it, not in every cell.`

/** One agent for each model, by the model's id. */
const buildAgents = (tools) => new Map(chatModels.map(({ id, model }) => [id, createAgent({
    model,
    tools: [...memoryTools, calculator, searchDocuments, readDocumentPages, ...tools],
    middleware: [memoryPrompt, documentPrompt, webGuard, memoryGuard],
    systemPrompt: SYSTEM_PROMPT
})]))

/** Used while Tavily can't be reached, so chat still works without web search. */
const agentsWithoutSearch = buildAgents([])

let agentsPromise = null

/**
 * Build the agents once and reuse them. If the Tavily tools can't be loaded, this
 * gives the agents without web search and the next call tries again.
 */
function loadAgents() {
    agentsPromise ??= adapter.listTools()
        .then(tools => buildAgents([createWebSearch(tools)]))
        .catch(error => {
            agentsPromise = null
            console.error("[agent] no web search:", error?.message ?? error)
            return agentsWithoutSearch
        })
    return agentsPromise
}

/**
 * The agent for one message. A slow connection carries on in the background for later messages.
 * @param {string} modelId
 */
async function getAgent(modelId) {
    let timer
    const timeout = new Promise(resolve => {
        timer = setTimeout(resolve, TOOLS_WAIT_MS, agentsWithoutSearch)
    })
    try {
        return (await Promise.race([loadAgents(), timeout])).get(modelId)
    } finally {
        clearTimeout(timer)
    }
}

// Warm up in the background so the first message doesn't wait for it.
loadAgents()

const CUT_OFF_NOTE = "\n\n*This reply was cut off, as it reached the maximum length.*"

/** `POST /conversation` — answer a message with an event stream. */
export async function handleMessage(req, res, next) {
    // Holds what was counted towards the user's limit until the reply begins.
    const pending = { refund: null }
    try {
        return await answerMessage(req, res, next, pending)
    } finally {
        await pending.refund?.().catch(error => console.error("[usage] refund failed:", error?.message ?? error))
    }
}

async function answerMessage(req, res, next, pending) {

    const { content, conversation: conversationId, documents: attachedIds = [], model: modelId = chatModels[0].id } = req.body
    const user = req.user
    const chatModel = chatModels.find(({ id }) => id === modelId)

    // The client disconnects when the user presses Stop (or leaves the chat):
    // abort the model too, instead of generating a reply nobody is reading.
    const abort = new AbortController()
    res.on("close", () => {
        if (!res.writableFinished) abort.abort()
    })

    // The model may ask for a web search before the response has started.
    let started = false
    const early = []
    const writeEvent = (text) => {
        if (!started) early.push(text)
        else if (!res.writableEnded && !res.destroyed) res.write(text)
    }

    let conversation = null
    let documents = []
    let usage
    const reserve = async () => {
        usage = await reserveUsage(user.id, chatModel, content)
        pending.refund = usage.refund
    }

    if (!conversationId) {
        documents = await getChatDocuments(user.id, null, attachedIds)
        await reserve()
        const { title } = await generateTitle(content)
        conversation = await createConversation(user.id, title)
    } else {
        conversation = await findConversationByIdForUser(conversationId, user.id)
        if (!conversation) {
            return next(new AppError(404, 'Conversation not found'))
        }
        documents = await getChatDocuments(user.id, conversation, attachedIds)
        await reserve()
    }

    // Older messages are covered by the summaries; only the rest are sent in full.
    const [history, recalled] = await Promise.all([
        getMessagesAfter(conversation.id, conversation.summarizedCount),
        recallFromOtherChats(user.id, conversation.id, content)
    ])
    const messages = history.map(msg => {
        if (msg.role === 'user') {
            // Files deleted since then can't be read any more.
            const kept = (msg.files ?? []).filter(({ document }) => documents.some(({ _id }) => String(_id) === String(document)))
            return new HumanMessage(withFileNote(msg.content, kept))

        } else if (msg.role === 'assistant') {
            return new AIMessage(withoutCitations(msg))
        }

        return null
    }).filter(Boolean)

    const summaries = getSummaries(conversation)
    if (summaries.length > 0) {
        messages.unshift(new HumanMessage(`Summary of the earlier part of this conversation, oldest first, for context only. If parts disagree, the later one is right.\n\n${summaries.join("\n\n")}`))
    }

    if (recalled) messages.unshift(new HumanMessage(recalled))

    const earlier = (conversation.documents ?? []).map(String)
    const files = documents
        .filter(({ _id }) => !earlier.includes(String(_id)))
        .map(({ _id, fileName }) => ({ document: _id, fileName }))

    messages.push(new HumanMessage(withFileNote(content, files)))

    // Open the agent stream (and read its first chunk) before answering, so a
    // model error can still be sent as a normal JSON error response.
    let opened
    try {
        opened = await openAgentStream(modelId, messages, {
            userId: user.id,
            conversationId: conversation.id,
            documents,
            // Chats from before `hadFiles` still have the files' names with their messages.
            hasFiles: documents.length > 0 || Boolean(conversation.hadFiles) || history.some(({ files }) => files?.length > 0),
            askForSearch: createApprover({
                userId: user.id,
                signal: abort.signal,
                onChange: approvals => writeEvent(`data: ${JSON.stringify({ approvals })}\n\n`),
                keepAlive: () => writeEvent(": waiting\n\n")
            })
        }, abort.signal)
        abort.signal.throwIfAborted()
    } catch (error) {
        if (abort.signal.aborted) {
            // Stopped before the reply began: keep nothing, as if never sent.
            if (!conversationId) await deleteConversation(conversation._id, user.id)
            return
        }
        console.error("[handleMessage] model failed to start:", error?.message ?? error)
        if (!conversationId) await deleteConversation(conversation._id, user.id)
        if (isProviderLimit(error)) return next(new AppError(429, providerLimitMessage(chatModel.name), [], MODEL_LIMIT))
        return next(new AppError(502, "The AI model failed to respond. Please try again."))
    }

    const { iterator, first, sources, cutOff } = opened
    pending.refund = null

    // Saved only now, so a failed attempt leaves no orphan message behind and
    // can be repeated with the same files.
    if (files.length > 0) await attachDocuments(conversation._id, files.map(({ document }) => document))
    const userMessage = await addMessage(conversation._id, "user", content, { files })


    //_________SET HEADERS________

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('connection', "keep-alive")

    //SERVER SENT EVENTS

    res.write(`data: ${JSON.stringify({
        conversationId: conversation.id,
        title: conversation.title
    })}\n\n`);
    started = true
    early.forEach(writeEvent)


    let reply = ""
    let sentSources = 0
    const toolStatus = trackToolStatus(documents)
    let failure = null
    try {
        for (let step = first; !step.done; step = await iterator.next()) {
            const [chunk] = step.value
            const status = toolStatus(chunk)
            if (status !== undefined) res.write(`data: ${JSON.stringify({ status })}\n\n`)
            // Tool results are streamed too; only the assistant's text is shown.
            if (chunk.getType() !== "ai" || !chunk.text) continue
            // Before the text that cites them, so the client can show page numbers at once.
            if (sources.length > sentSources) {
                res.write(`data: ${JSON.stringify({ sources: sources.map(toSource) })}\n\n`)
                sentSources = sources.length
            }
            reply += chunk.text
            res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
        }
        if (cutOff.isCutOff) {
            reply += CUT_OFF_NOTE
            res.write(`data: ${JSON.stringify({ chunk: CUT_OFF_NOTE })}\n\n`)
        }
    } catch (error) {
        // When stopped by the user there is nobody to report to; the part
        // written so far is still saved below.
        if (!abort.signal.aborted) {
            console.error("[handleMessage] model failed mid-stream:", error?.message ?? error)
            failure = isProviderLimit(error)
                ? `${providerLimitMessage(chatModel.name)} Choose another model and send your message again.`
                : "The AI model stopped responding. Please try again."
        }
    }

    // Also when it was stopped or failed halfway.
    await usage.addReply(reply).catch(error => console.error("[usage] reply not counted:", error?.message ?? error))

    // Save before ending the response, so that once the client sees the reply
    // as finished, a reload or a follow-up message is sure to find it.
    let current = null
    const saved = [userMessage]
    try {
        // The conversation may have been deleted while the reply was streaming.
        current = await findConversationByIdForUser(conversation._id, user.id)
        if (current && reply) saved.push(await addMessage(conversation._id, "assistant", reply, { sources: citedSources(reply, sources).map(toSource) }))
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

/** A source without the fields only the tools need. */
const toSource = ({ number, document, fileName, unit, pageNumber, excerpt }) => ({ number, document, fileName, unit, pageNumber, excerpt })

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
 * @param {string} modelId
 * @param {import("langchain").BaseMessage[]} messages
 * @param {Object} context For the tools and guards, through the run config.
 * @param {string} context.userId
 * @param {string} context.conversationId
 * @param {import("../types/document.js").UserDocumentFile[]} context.documents Files the document tools can read.
 * @param {boolean} context.hasFiles Whether the chat has or had files, so web searches need the user's permission.
 * @param {(query: string) => Promise<boolean>} context.askForSearch Asks for that permission.
 * @param {AbortSignal} signal Stops the model and any running tool.
 */
async function openAgentStream(modelId, messages, context, signal) {
    for (let attempt = 1; ; attempt++) {
        try {
            const agent = await getAgent(modelId)
            const cutOff = createCutOffWatcher()
            const sources = [] // filled by the document tools while the reply streams
            const stream = await agent.stream({ messages },
                {
                    streamMode: "messages",
                    signal,
                    callbacks: [cutOff.handler],
                    configurable: {
                        ...context,
                        sources
                    }
                })
            const iterator = stream[Symbol.asyncIterator]()
            const first = await iterator.next()
            return { iterator, first, sources, cutOff }
        } catch (error) {
            if (attempt >= 2 || !isRetryableModelError(error)) throw error
        }
    }
}


/** `GET /conversation/models` — models the user can choose from, the default first, with what is left of today's limits. */
export async function getModels(req, res) {
    const { resetsAt, usage } = await getUsage(req.user.id)
    return sendSuccess(res, 200, 'Models Fetched Successfully', {
        models: chatModels.map(({ id, name }) => ({ id, name, usage: usage[id] })),
        resetsAt
    })
}

/** `POST /conversation/approvals/:approvalId` — answer a question asked in the event stream of a reply. */
export async function answerQuestion(req, res, next) {
    if (!answerApproval(req.params.approvalId, req.user.id, req.body.allow)) {
        return next(new AppError(404, 'This question is no longer open'))
    }
    return sendSuccess(res, 200, 'Answer received')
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
    const { conversationId } = req.params
    const conversation = await findConversationByIdForUser(conversationId, req.user.id)
    const documents = conversation?.documents?.length > 0 ? await findDocumentsForUser(conversation.documents, req.user.id) : []
    // Files first: if that fails, the chat is still there to try again.
    await deleteDocuments(documents)
    const deleted = conversation && await deleteConversation(conversationId, req.user.id)
    if (!deleted) {
        return next(new AppError(404, 'Conversation not found'))
    }
    return sendSuccess(res, 200, 'Conversation Deleted Successfully')
}

export async function getConversationDocuments(req, res, next) {
    const conversation = await findConversationByIdForUser(req.params.conversationId, req.user.id)
    if (!conversation) {
        return next(new AppError(404, 'Conversation not found'))
    }
    const documents = await getChatDocuments(req.user.id, conversation, [])
    return sendSuccess(res, 200, 'Documents Fetched Successfully', { documents: documents.map(toDocumentResponse) })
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

