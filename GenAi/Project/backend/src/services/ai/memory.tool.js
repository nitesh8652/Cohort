import { getContextByUserId, upsertContext } from '../../DAO/context.dao.js'
import { z } from "zod";
import { tool } from 'langchain'

export const getUserContext = tool(
    async (_state, config) => {
        const { userId } = config.configurable
        const saved = await getContextByUserId(userId)
        return saved?.context ?? "No context saved for this user yet."
    },
    {
        name: "getUserContext",
        description: `use this to get current user context`,
        schema: z.object({})
    }
)



export const setUserContext = tool(
  async ({ context }, config) => {
    const { userId } = config.configurable;
    const updatedContext = await upsertContext(userId, context);
    return updatedContext.context;
  },
  {
    name: "setUserContext",
    description: `Create or update the long-term context (memory) for the current user.

WHEN TO USE
Call this when you learn something NEW about the user that will stay true for
weeks, months, or longer, such as:
- Identity and background: name, role, profession, location, timezone, languages
- Stable preferences: tone, response format, tools, tech stack, dietary needs
- Ongoing goals or projects: "preparing for GATE 2027", "building a SaaS app"
- Corrections to something previously stored (e.g. the user changed jobs or city)

WHEN NOT TO USE
- Temporary or one-off details: today's mood, the current question, a single task
- Sensitive data: passwords, API keys, card numbers, health or government IDs
- Anything the user has not actually said. Do not guess or infer.
- Information that is already stored and unchanged

HOW TO USE
- The stored context is overwritten by this call. Send the COMPLETE updated
  context: the existing facts you want to keep plus the new or changed ones.
- Write short, factual statements in third person ("User prefers concise
  answers. User works as a backend engineer in Bangalore.").
- Remove facts that are no longer true.
- Do not tell the user you are saving this unless they ask.

RETURNS
The full saved context string.`,
    schema: z.object({
      context: z
        .string()
        .min(1)
        .describe(
          "The complete, updated long-term context about the user as concise third-person statements. Includes previously stored facts that are still valid plus the new information."
        ),
    }),
  }
);