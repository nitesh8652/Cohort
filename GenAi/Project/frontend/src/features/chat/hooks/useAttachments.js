import { useCallback, useEffect, useRef, useState } from "react";
import { toApiError } from "../../../shared/api/apiError.js";
import { deleteDocument, fetchConversationDocuments, fetchDocument, uploadDocument } from "../api/documents.api.js";

/**
 * @typedef {Object} Attachment
 * @property {string} key
 * @property {string} [id]      Document id, once uploaded.
 * @property {string} fileName
 * @property {"uploading" | "processing" | "ready" | "failed"} status
 * @property {string} [error]   Why it failed.
 * @property {boolean} sent     Sent with a message, so no longer in the composer.
 */

// The server enforces the same limits.
export const ACCEPTED_FILES = ".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.jpg,.jpeg,.png,.webp";
const MB = 1024 * 1024;
const maxMbOf = (extension) => (/^\.(pdf|jpe?g|png|webp)$/.test(extension) ? 10 : 2);

/** What to save other formats as. */
const SAVE_AS = { ".doc": ".docx", ".ppt": ".pptx", ".xls": ".xlsx", ".heic": ".jpg", ".heif": ".jpg", ".tif": ".pdf", ".tiff": ".pdf" };
const MAX_FILES = 5;

const POLL_MS = 1000;

let lastKey = 0;

/** Why a file can't be uploaded, if so. */
function problemWith(file) {
  const extension = /\.[^.]+$/.exec(file.name)?.[0].toLowerCase() ?? "";
  if (Object.hasOwn(SAVE_AS, extension)) return `Save it as ${SAVE_AS[extension]} and attach that`;
  if (!ACCEPTED_FILES.split(",").includes(extension)) return "Use PDF, Word, PowerPoint, Excel, .csv, .txt, .md or an image";
  if (file.size > maxMbOf(extension) * MB) return `Larger than ${maxMbOf(extension)} MB`;
  if (file.size === 0) return "This file is empty";
  return null;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Files of the open chat, and those waiting to be sent with the next message.
 * @param {string | null} conversationId `null` for a new, unsaved chat.
 */
export function useAttachments(conversationId) {
  const [attachments, setAttachments] = useState(/** @type {Attachment[]} */ ([]));

  /** Chat whose files are in memory. */
  const loadedIdRef = useRef(/** @type {string | null} */ (null));
  /** Running uploads by attachment key. */
  const uploadsRef = useRef(/** @type {Map<string, AbortController>} */ (new Map()));

  const update = (key, fields) =>
    setAttachments((prev) => prev.map((a) => (a.key === key ? { ...a, ...fields } : a)));

  const abortUploads = () => {
    for (const controller of uploadsRef.current.values()) controller.abort();
    uploadsRef.current.clear();
  };

  // Load the files when switching chats. A chat just created here already has them.
  useEffect(() => {
    if (conversationId && conversationId === loadedIdRef.current) return;
    abortUploads();
    loadedIdRef.current = conversationId;
    setAttachments([]);
    if (!conversationId) return;

    let cancelled = false;
    fetchConversationDocuments(conversationId)
      .then((documents) => {
        if (cancelled) return;
        const sent = documents.map(({ id, fileName }) => ({ key: id, id, fileName, status: "ready", sent: true }));
        // Files may have been added while this was loading.
        setAttachments((prev) => [...sent, ...prev.filter((a) => !sent.some(({ id }) => id === a.id))]);
      })
      .catch(() => {}); // the message list already shows that the chat can't be loaded

    return () => {
      cancelled = true;
      loadedIdRef.current = null; // or the next run would skip loading (StrictMode runs effects twice on mount)
    };
  }, [conversationId]);

  useEffect(() => abortUploads, []);

  const upload = async (key, file) => {
    const controller = new AbortController();
    const { signal } = controller;
    uploadsRef.current.set(key, controller);
    try {
      let document = await uploadDocument(file, signal);
      update(key, { id: document.id, status: document.status });
      while (document.status === "processing") {
        await wait(POLL_MS);
        if (signal.aborted) return;
        try {
          document = await fetchDocument(document.id, signal);
        } catch (error) {
          // A dropped connection says nothing about the file, so keep asking.
          if (signal.aborted || error?.response) throw error;
        }
      }
      update(key, { status: document.status, error: document.error ?? undefined });
    } catch (error) {
      if (!signal.aborted) update(key, { status: "failed", error: toApiError(error).message });
    } finally {
      uploadsRef.current.delete(key);
    }
  };

  /** @param {Iterable<File>} files */
  const add = (files) => {
    let count = attachments.filter(({ status }) => status !== "failed").length;
    const added = Array.from(files, (file) => {
      const error = problemWith(file) ?? (count >= MAX_FILES ? `A chat can have at most ${MAX_FILES} files` : null);
      if (!error) count++;
      return { file, attachment: { key: `file-${++lastKey}`, fileName: file.name, status: error ? "failed" : "uploading", error, sent: false } };
    });
    setAttachments((prev) => [...prev, ...added.map(({ attachment }) => attachment)]);
    for (const { file, attachment } of added) if (!attachment.error) void upload(attachment.key, file);
  };

  /** Remove a file that was not sent, and delete it from the server. @param {Attachment} attachment */
  const remove = ({ key, id }) => {
    uploadsRef.current.get(key)?.abort();
    if (id) deleteDocument(id).catch(() => {}); // nothing depends on it
    setAttachments((prev) => prev.filter((a) => a.key !== key));
  };

  const unsent = attachments.filter((a) => !a.sent);

  /** Move the files out of the composer, into the message being sent. Failed ones are dropped. */
  const takeForMessage = () => {
    const taken = unsent.filter(({ status }) => status === "ready");
    setAttachments((prev) =>
      prev.filter((a) => a.status !== "failed").map((a) => (taken.some(({ key }) => key === a.key) ? { ...a, sent: true } : a)),
    );
    return taken.map(({ id, fileName }) => ({ document: id, fileName }));
  };

  /** Put files back in the composer, as their message was not sent. */
  const giveBack = useCallback((files) => {
    setAttachments((prev) => prev.map((a) => (files.some((file) => file.document === a.id) ? { ...a, sent: false } : a)));
  }, []);

  /** The open chat was saved under this id, so its files don't need loading. */
  const setChatId = useCallback((id) => {
    loadedIdRef.current = id;
  }, []);

  return {
    /** Files in the composer. */
    unsent,
    /** A file is still being uploaded or read, so a message can't use it yet. */
    isBusy: attachments.some(({ status }) => status === "uploading" || status === "processing"),
    add,
    remove,
    takeForMessage,
    giveBack,
    setChatId,
  };
}
