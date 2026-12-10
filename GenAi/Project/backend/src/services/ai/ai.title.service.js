import { ChatGroq } from "@langchain/groq"
import { env } from "../../config/env.js"
import { SystemMessage, HumanMessage } from "langchain"
import * as z from "zod"


const model = new ChatGroq({
    model: "qwen/qwen3.8-27b",
    apiKey: env.GROQ_API_KEY
})

const structuredModel = model.withStructuredOutput(z.object({
    title: z.string().describe("The title of the Conversation on the basis of user message")
}))

const MAX_TITLE_LENGTH = 60

const systemMessage = new SystemMessage(`
    you are an ai assistant that generates a concise and relevant title for a conversation based on the users message.

    ##Follow these guidelines:
    The title should be concise and relevant to the user's message.
    The title should be no longer than 60 characters.
    Avoid using generic titles like "Chat" or "Conversation".
    Focus on the main topic or intent of the user's message.

    `)

function truncate(text, max) {
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** Title made from the user's own words, used when the model can't give one. */
function fallbackTitle(message) {
    const text = String(message).replace(/\s+/g, " ").trim()
    return text ? truncate(text, 50) : "New conversation"
}

/**
 * Generate a short title for a new conversation. Never throws: a title is nice
 * to have, so on any model error it falls back to the start of the message.
 * @param {string} message The user's first message.
 * @returns {Promise<{ title: string }>}
 */
export async function generateTitle(message) {
    try {
        const response = await structuredModel.invoke([systemMessage, new HumanMessage(message)])
        const title = typeof response?.title === "string" ? response.title.trim() : ""
        if (title) return { title: truncate(title, MAX_TITLE_LENGTH) }
    } catch (error) {
        console.error("Error generating title:", error?.message ?? error)
    }
    return { title: fallbackTitle(message) }
}