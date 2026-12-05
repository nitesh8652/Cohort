import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { generateTitle } from "../services/ai/ai.title.service.js";

export async function handleMessage(req, res) {
    const { content, conversation:conversationId } = req.body
    const user = req.user
    
    let conversation = null

    if (!conversationId) {
        const (title) = await generateTitle(content)
    }
}