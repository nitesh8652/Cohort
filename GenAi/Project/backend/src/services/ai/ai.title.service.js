import { ChatGroq } from "@langchain/groq"
import { env } from "../../config/env.js"
import { SystemMessage, HumanMessage, SystemMessage } from "langchain"
import * as z from "zod"


const model = new ChatGroq({
    model: "qwen/qwen3.8-27b",
    apiKey: env.GROQ_API_KEY
})

const structuredModel = model.withStructuredOutput(z.object({
    title: z.string().min(1).max(60).describe("The title of the Conversation on the basis of user message")
}))

export async function generateTitle(message) {
    const systemMessage = new SystemMessage(`
    you are an ai assistant that generates a concise and relevant title for a conversation based on the users message.
    
    ##Follow these guidelines:
    The title should be concise and relevant to the user's message.
    The title should be no longer than 60 characters.
    Avoid using generic titles like "Chat" or "Conversation".
    Focus on the main topic or intent of the user's message.

    `)

    const humanMessage = new HumanMessage(message)

    const response = await structuredModel.invoke([ systemMessage, humanMessage])
        return response

}