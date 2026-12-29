import { fetchDocumentFile } from "../api/documents.api.js";

/** Long enough for the new tab or the download to have read the file. */
const KEEP_MS = 60_000;

/**
 * Open a cited file: a PDF in a new tab at the cited page, an image in a new
 * tab, and anything else as a download, since browsers can't show it.
 * @param {import("./citations.js").Source} source
 * @returns {Promise<void>} Rejects if the file can't be fetched.
 */
export async function openSource({ document: documentId, fileName, pageNumber }) {
  const isPdf = /\.pdf$/i.test(fileName);
  const isImage = /\.(jpe?g|png|webp)$/i.test(fileName);
  // Opened before waiting for the file, or the browser blocks it as a pop-up.
  const tab = isPdf || isImage ? window.open("", "_blank") : null;
  try {
    const url = URL.createObjectURL(await fetchDocumentFile(documentId));
    setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
    if (tab) {
      tab.location.replace(isPdf ? `${url}#page=${pageNumber}` : url);
      return;
    }
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
  } catch (error) {
    tab?.close();
    throw error;
  }
}
