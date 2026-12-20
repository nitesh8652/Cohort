import { authorizedFetch, httpClient } from "../../../shared/api/httpClient.js";

/**
 * Chat API layer — the only place the chat feature talks HTTP.
 *
 * @typedef {Object} Conversation
 * @property {string} _id
 * @property {string} title
 * @property {string} [lastMessage]
 * @property {string} [createdAt]
 * @property {string} [lastUpdated]
 *
 * @typedef {Object} ChatMessage
 * @property {string} _id
 * @property {"user" | "assistant" | "tool"} role
 * @property {string} content
 * @property {string} [createdAt]
 */

/** @returns {Promise<Conversation[]>} The user's conversations, most recent first. */
export async function listConversations() {
  const { data } = await httpClient.get("/conversation");
  const payload = data.data ?? {};
  return payload.conversations ?? payload.conversation ?? [];
}

/**
 * @param {string} conversationId
 * @returns {Promise<ChatMessage[]>}
 */
export async function fetchMessages(conversationId) {
  const { data } = await httpClient.get(`/conversation/messages/${conversationId}`);
  return data.data?.messages ?? [];
}

/**
 * Rename a conversation.
 * @param {string} conversationId
 * @param {string} title
 * @returns {Promise<string>} The title as saved.
 */
export async function renameConversation(conversationId, title) {
  const { data } = await httpClient.patch(`/conversation/${conversationId}`, { title });
  return data.data.title;
}

/**
 * Delete a conversation and all its messages.
 * @param {string} conversationId
 * @returns {Promise<void>}
 */
export async function deleteConversation(conversationId) {
  await httpClient.delete(`/conversation/${conversationId}`);
}

/**
 * Send a message and stream the assistant's reply.
 *
 * The server answers with server-sent events: first
 * `{ conversationId, title }`, then one `{ chunk }` per token.
 *
 * @param {Object} options
 * @param {string} options.content
 * @param {string | null} options.conversationId  `null` starts a new conversation.
 * @param {AbortSignal} [options.signal]
 * @param {(meta: { conversationId: string, title: string }) => void} options.onMeta
 * @param {(text: string) => void} options.onChunk
 * @returns {Promise<void>} Resolves when the stream ends.
 */
export async function streamMessage({ content, conversationId, signal, onMeta, onChunk }) {
  const response = await authorizedFetch("/conversation", {
    method: "POST",
    body: JSON.stringify(conversationId ? { content, conversation: conversationId } : { content }),
    signal,
  });

  if (!response.ok || !response.body) {
    let message = "Something went wrong. Please try again.";
    try {
      const body = await response.json();
      if (typeof body?.message === "string") message = body.message;
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;

    // Events are separated by a blank line.
    let boundary;
    while ((boundary = buffer.indexOf("\n\n")) !== -1) {
      const rawEvent = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);

      const data = rawEvent
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!data) continue;

      let event;
      try {
        event = JSON.parse(data);
      } catch {
        continue;
      }

      if (typeof event.error === "string") throw Object.assign(new Error(event.error), { status: response.status });
      if (event.conversationId) onMeta({ conversationId: event.conversationId, title: event.title });
      if (typeof event.chunk === "string" && event.chunk) onChunk(event.chunk);
    }
  }
}
