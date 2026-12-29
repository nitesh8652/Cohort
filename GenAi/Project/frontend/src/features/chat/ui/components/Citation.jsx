import { createContext, useContext, useState } from "react";
import { FileIcon } from "../../../../shared/ui/Icons.jsx";
import { citedPages, pageLabel, sourcesFor } from "../../lib/citations.js";
import { openSource } from "../../lib/openSource.js";

/** Sources of the message being shown. */
export const SourcesContext = createContext(/** @type {import("../../lib/citations.js").Source[]} */ ([]));

/** Opens a file when clicked, and shows when it is gone. */
function FileButton({ file, name, title = name, className, children }) {
  const [failed, setFailed] = useState(false);
  const open = () => {
    setFailed(false);
    openSource(file).catch(() => setFailed(true));
  };
  return (
    <button
      type="button"
      onClick={open}
      aria-label={failed ? `${name}: this file is no longer available` : `Open ${name}`}
      title={failed ? "This file is no longer available" : title}
      className={`${className} ${failed ? "line-through opacity-60" : ""}`}
    >
      {children}
    </button>
  );
}

function SourceButton({ source, ...props }) {
  const name = `${source.fileName}, ${pageLabel(source)}`;
  return <FileButton file={source} name={name} title={`${name}\n\n${source.excerpt}`} {...props} />;
}

/** A [1] in a reply, shown as its page. A number without a source stays as written. */
export function Citation({ node, children, "data-numbers": numbers = "" }) {
  const sources = useContext(SourcesContext);
  const cited = sourcesFor(String(numbers).split(",").map(Number), sources);
  if (cited.length === 0) return <>{children}</>;
  const severalFiles = new Set(sources.map((s) => s.document)).size > 1;
  return cited.map((source) => (
    <SourceButton
      key={source.number}
      source={source}
      className="mx-0.5 inline-flex max-w-52 rounded-md bg-bubble px-1.5 py-0.5 align-baseline font-sans text-[11px] leading-tight text-muted transition-colors hover:text-ink"
    >
      <span className="truncate">
        {severalFiles && `${source.fileName}, `}
        {pageLabel(source)}
      </span>
    </SourceButton>
  ));
}

/** Files sent with a user message. @param {{ files: { document: string, fileName: string }[] }} props */
export function MessageFiles({ files }) {
  return (
    <ul aria-label="Attached files" className="flex flex-wrap justify-end gap-2">
      {files.map(({ document, fileName }) => (
        <li key={document} className="max-w-full">
          <FileButton
            file={{ document, fileName, pageNumber: 1 }}
            name={fileName}
            className="flex max-w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink transition-colors hover:bg-bubble"
          >
            <FileIcon className="size-4 shrink-0 text-accent" />
            <span className="max-w-60 truncate">{fileName}</span>
          </FileButton>
        </li>
      ))}
    </ul>
  );
}

/** The pages a reply cites, listed below it. */
export function SourceList({ content, sources }) {
  const pages = citedPages(content, sources);
  if (pages.length === 0) return null;
  return (
    <div className="mt-4 font-sans">
      <h3 className="mb-1.5 text-xs font-medium text-muted">Sources</h3>
      <ul className="flex flex-wrap gap-2">
        {pages.map((source) => (
          <li key={source.number} className="max-w-full">
            <SourceButton
              source={source}
              className="flex max-w-full items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs text-ink transition-colors hover:bg-bubble"
            >
              <FileIcon className="size-3.5 shrink-0 text-muted" />
              <span className="max-w-48 truncate">{source.fileName}</span>
              <span className="shrink-0 text-muted">{pageLabel(source)}</span>
            </SourceButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
