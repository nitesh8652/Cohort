import { tool } from "langchain";
import * as z from "zod"
import fs from "fs/promises"
import path from "path"

export const upsertFiles = tool(
    async function ({ files }) {
        await Promise.all(files.map(async file => {
            return await fs.writeFile(file.path, file.content)
        }))
        return "file created successfully"
    },
    {
        name: "upsertFiles",
        description: "Create mulitple files at onces and create if not existed",
        schema: z.object({
            files: z.array(z.object({
                path: z.string().describe("absolute path of the file to be created/updated"),
                content: z.string().describe("content to the file to be updated or deleted")
            }))
        })
    }
)

export const readFiles = tool(
    async function ({files}){
        const results = await Promise.all(files.map(async file=>{
            const content = await fs.readFile(file.path, "utf-8")
            return {path:file.path, content}
        }))
        return JSON.stringify(results)
    },{
        name:"readFiles",
        description:"Read the content of multiple files at once",
        schema:z.object({
            files:z.object({
                path:z.string().describe("absolute path of file to be read")
            })
        })
    }   
)


export const listFiles = tool(
    async function ({folder}){
        const results = []
        async function traverse(currentFolder){
            const entries = await fs.readdir(currentFolder,{ withFileTypes:True})
            for(const entry of entries){
                const fullPath = `${}`
            }
        }
    }
)