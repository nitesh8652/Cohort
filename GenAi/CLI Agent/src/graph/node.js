import { ChatGroq } from "@langchain/groq"
import { getApiKey } from '../utils/file.utils.js'
import { AIMessage, tool, ToolMessage } from 'langchain'
import { upsertFiles, readFiles, listFiles } from "../tools/file.tools.js"
import * as fileTools from '../tools/file.tools.js'
import rl from "../utils/readline.js"

//node for state graph
export async function LLMNODE(state) {
    const { apikey, error } = await getApiKey()
    if (error) throw new Error(error)

    const model = new ChatGroq({
        model: "openai/gpt-oss-120b",
        apiKey: apikey,
    })

    const modelWithTool = model.bindTools([upsertFiles, readFiles, listFiles])

    const stream = await modelWithTool.stream(state.messages)

    process.stdout.write("AI: ")

    let aiMessage = ''
    for await (const chunk of stream) {
        process.stdout.write(chunk.text)
        if (!aiMessage) aiMessage = chunk
        else aiMessage = aiMessage.concat(chunk)
    }
    process.stdout.write("\n")
    return {
        messages: [
            ...state.messages,
             aiMessage
        ]
    }
}   

//handles tool calls from ai 

export async function TOOLNODE(state, config){
    const messages = state.messages
    const lastMessage = state.messages[state.messages.length - 1]
    const toolCalls = lastMessage.tool_calls

    const toolResults = []

    for (const toolCall of toolCalls){
        switch(toolCall.name){
            case "upsertFiles": {
                process.stdout.write(`[Tool]: updating/creating files ${toolCall.args.files.map(f => f.path).join(", ")}\n`)
                const userInput = await rl.question("Do You Want to proceed? Y/N ")
                const answer = userInput.trim().toLowerCase()
                if (answer !== "y" && answer !== "yes") {
                    process.stdout.write("Aborting \n")
                    toolResults.push(new ToolMessage({
                        content: "User aborted the file update",
                        tool_call_id: toolCall.id
                    }))
                    break
                }
                toolResults.push(await fileTools.upsertFiles.invoke(toolCall))
                break
            }

            case "readFiles":
                process.stdout.write(`[Tool]: reading files\n`)
                toolResults.push(await fileTools.readFiles.invoke(toolCall))
                break

            case "listFiles":
                process.stdout.write(`[Tool]: listing files\n`)
                toolResults.push(await fileTools.listFiles.invoke(toolCall))
                break

            default:
                process.stdout.write(`[Tool]: unknown tool ${toolCall.name}\n`)
                // every tool call needs a reply, or the next LLM call fails
                toolResults.push(new ToolMessage({
                    content: `Unknown tool: ${toolCall.name}`,
                    tool_call_id: toolCall.id
                }))
                break
        }
    }


    return{
        messages:[
            ...state.messages,
            ...toolResults
        ]
    }
}