import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod"

const server = new McpServer({name:"calendar-server", version:"1.0.0"})

const EVENTS =[]

server.registerTool(
    "createEvent",
    {
        description:"Create a new calender event",
        inputSchema:z.object({
            title:z.string().describe("title of the event"),
            start:z.string().describe("start time of the event"),
            end:z.string().describe("end time of the event")
        })
    },
    async ({title, start, end}) => {
        const event = { title, start, end}
        EVENTS.push(event);
        return{
            content:[
                {
                    type:"text",
                    text:`event created: ${title} from ${start} to ${end}`
                }
            ]
        }
    }
)


const transport = new StdioServerTransport()
await server.connect(transport)