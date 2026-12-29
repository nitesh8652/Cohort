import { CloseIcon, FileIcon } from "../../../../shared/ui/Icons.jsx";
import { Spinner } from "../../../../shared/ui/Spinner.jsx";

const STATUS_LABELS = { uploading: "Uploading…", processing: "Reading…" };

/**
 * Files waiting to be sent, shown inside the composer.
 * @param {{
 *   attachments: import("../../hooks/useAttachments.js").Attachment[],
 *   onRemove: (attachment: import("../../hooks/useAttachments.js").Attachment) => void,
 * }} props
 */
export function AttachmentList({ attachments, onRemove }) {
  if (attachments.length === 0) return null;
  return (
    <ul aria-label="Attached files" className="mb-2 flex flex-wrap gap-2">
      {attachments.map((attachment) => {
        const { key, fileName, status, error } = attachment;
        const label = STATUS_LABELS[status];
        return (
          <li
            key={key}
            className={`flex max-w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
              error ? "border-transparent bg-danger-soft text-danger" : "border-line bg-paper text-ink"
            }`}
          >
            {label ? <Spinner className="size-4 shrink-0" /> : <FileIcon className="size-4 shrink-0" />}
            <span className="min-w-0">
              <span className="block max-w-48 truncate" title={fileName}>
                {fileName}
              </span>
              {(error || label) && (
                <span role={error ? "alert" : "status"} className={error ? "block" : "block text-muted"}>
                  {error ?? label}
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => onRemove(attachment)}
              aria-label={`Remove ${fileName}`}
              title="Remove file"
              className="grid size-5 shrink-0 place-items-center rounded-md text-muted hover:bg-bubble hover:text-ink"
            >
              <CloseIcon className="size-3.5" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
