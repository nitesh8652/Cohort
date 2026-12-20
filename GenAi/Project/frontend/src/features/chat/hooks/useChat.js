import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { toApiError } from "../../../shared/api/apiError.js";
import { fetchMessages, streamMessage } from "../api/chat.api.js";
import { conversationTouched } from "../state/chat.slice.js";

/**
 * @typedef {Object} UiMessage
 * @property {string} id
 * @property {"user" | "assistant"} role
 * @property {string} content
 * @property {boolean} [streaming]  Assistant reply still arriving.
 * @property {string} [error]       Why the reply failed.
 */

let localId = 0;
const nextId = () => `local-${++localId}`;

/** Abort reason that tells the Stop button apart from leaving the chat. */
const STOPPED = "stopped";

/**
 * Messages of the open conversation, plus sending with a streamed reply.
 *
 * @param {string | null} conversationId  `null` for a new, unsaved chat.
 * @param {Object} options
 * @param {(conversationId: string) => void} options.onCreated
 *        Called once the server assigns an id to a new chat.
 * @param {(text: string) => void} options.onUnsent
 *        Called with the message when it was stopped before the reply began;
 *        the server keeps nothing in that case.
 */
export function useChat(conversationId, { onCreated, onUnsent }) {
  const dispatch = useDispatch();
  const [messages, setMessages] = useState(/** @type {UiMessage[]} */ ([]));
  const [loadStatus, setLoadStatus] = useState(/** @type {"idle" | "loading" | "ready" | "error"} */ ("idle"));
  const [isStreaming, setIsStreaming] = useState(false);

  /** Id of the conversation whose messages are already in memory. */
  const loadedIdRef = useRef(/** @type {string | null} */ (null));
  const abortRef = useRef(/** @type {AbortController | null} */ (null));
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;
  const onUnsentRef = useRef(onUnsent);
  onUnsentRef.current = onUnsent;

  // Load history when switching conversations. A chat we just created while
  // streaming is already in memory, so it is not refetched.
  useEffect(() => {
    if (conversationId && conversationId === loadedIdRef.current) return;

    abortRef.current?.abort();
    loadedIdRef.current = conversationId;
    setIsStreaming(false);

    if (!conversationId) {
      setMessages([]);
      setLoadStatus("ready");
      return;
    }

    let cancelled = false;
    setMessages([]);
    setLoadStatus("loading");
    fetchMessages(conversationId)
      .then((list) => {
        if (cancelled) return;
        setMessages(
          list
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({ id: m._id, role: m.role, content: m.content })),
        );
        setLoadStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setLoadStatus("error");
      });

    return () => {
      cancelled = true;
      // Forget the cancelled load, or the next run would skip fetching and stay
      // on the spinner (StrictMode runs effects twice on mount).
      loadedIdRef.current = null;
    };
  }, [conversationId]);

  // Stop any reply in flight when the page unmounts.
  useEffect(() => () => abortRef.current?.abort(), []);

  const updateAssistant = (id, update) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...update(m) } : m)));

  const send = useCallback(
    async (text) => {
      const content = text.trim();
      if (!content || isStreaming) return;

      const userId = nextId();
      const assistantId = nextId();
      setMessages((prev) => [
        ...prev,
        { id: userId, role: "user", content },
        { id: assistantId, role: "assistant", content: "", streaming: true },
      ]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      const startedIn = loadedIdRef.current;
      let replyBegan = false;

      try {
        await streamMessage({
          content,
          conversationId: startedIn,
          signal: controller.signal,
          onMeta: ({ conversationId: id, title }) => {
            replyBegan = true;
            dispatch(conversationTouched({ _id: id, title }));
            if (!startedIn) {
              loadedIdRef.current = id;
              onCreatedRef.current(id);
            }
          },
          onChunk: (chunk) => updateAssistant(assistantId, (m) => ({ content: m.content + chunk })),
        });
        updateAssistant(assistantId, () => ({ streaming: false }));
      } catch (error) {
        if (controller.signal.aborted) {
          // Show only what the server saved: no empty reply, and no message at
          // all if it was stopped before the reply began.
          setMessages((prev) =>
            prev
              .filter((m) => m.id !== assistantId || m.content)
              .filter((m) => m.id !== userId || replyBegan)
              .map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
          );
          if (!replyBegan && controller.signal.reason === STOPPED) onUnsentRef.current(content);
        } else {
          const message = error?.status !== undefined ? error.message : toApiError(error).message;
          updateAssistant(assistantId, () => ({ streaming: false, error: message }));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsStreaming(false);
        }
      }
    },
    [dispatch, isStreaming],
  );

  // Closing the request also makes the server stop the model.
  const stop = useCallback(() => abortRef.current?.abort(STOPPED), []);

  return { messages, loadStatus, isStreaming, send, stop };
}
