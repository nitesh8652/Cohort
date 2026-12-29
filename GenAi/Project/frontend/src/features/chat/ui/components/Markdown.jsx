import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkCitations } from "../../lib/citations.js";
import { Citation } from "./Citation.jsx";
import { CheckIcon, CopyIcon } from "../../../../shared/ui/Icons.jsx";

/** Fenced code block with a language label and a copy button. */
function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: nothing to do.
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-line bg-sidebar font-sans">
      <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs text-muted">
        <span>{language || "code"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-paper hover:text-ink"
        >
          {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="scroll-thin overflow-x-auto p-4 text-[13px] leading-relaxed">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

/** @type {import("react-markdown").Components} */
const components = {
  p: ({ node, ...props }) => <p className="my-3 first:mt-0 last:mb-0" {...props} />,
  h1: ({ node, ...props }) => <h1 className="mt-6 mb-3 text-2xl font-semibold first:mt-0" {...props} />,
  h2: ({ node, ...props }) => <h2 className="mt-6 mb-3 text-xl font-semibold first:mt-0" {...props} />,
  h3: ({ node, ...props }) => <h3 className="mt-5 mb-2 text-lg font-semibold first:mt-0" {...props} />,
  ul: ({ node, ...props }) => <ul className="my-3 list-disc space-y-1.5 pl-6 marker:text-muted" {...props} />,
  ol: ({ node, ...props }) => <ol className="my-3 list-decimal space-y-1.5 pl-6 marker:text-muted" {...props} />,
  li: ({ node, ...props }) => <li className="pl-1" {...props} />,
  a: ({ node, ...props }) => (
    <a className="text-accent underline underline-offset-2 hover:text-accent-strong" target="_blank" rel="noreferrer" {...props} />
  ),
  // Never load images from a reply: a web page can trick the model into writing
  // one whose URL carries the user's data, and the browser would send it at once.
  img: ({ alt }) => <span className="text-muted">[image{alt ? `: ${alt}` : ""}]</span>,
  blockquote: ({ node, ...props }) => <blockquote className="my-4 border-l-2 border-line pl-4 text-muted" {...props} />,
  cite: Citation,
  hr: () => <hr className="my-6 border-line" />,
  table: ({ node, ...props }) => (
    <div className="scroll-thin my-4 overflow-x-auto rounded-xl border border-line font-sans text-sm">
      <table className="w-full border-collapse" {...props} />
    </div>
  ),
  th: ({ node, ...props }) => <th className="border-b border-line bg-sidebar px-3 py-2 text-left font-semibold" {...props} />,
  td: ({ node, ...props }) => <td className="border-b border-line px-3 py-2 align-top" {...props} />,
  pre: ({ children }) => <>{children}</>,
  code: ({ node, className, children, ...props }) => {
    const text = String(children ?? "");
    const language = /language-(\w+)/.exec(className ?? "")?.[1];
    const isBlock = Boolean(language) || text.includes("\n");
    if (isBlock) return <CodeBlock language={language} code={text.replace(/\n$/, "")} />;
    return (
      <code className="rounded-md bg-bubble px-1.5 py-0.5 font-mono text-[0.85em]" {...props}>
        {children}
      </code>
    );
  },
};

/** Render an assistant reply written in GitHub-flavoured Markdown. */
export const Markdown = memo(function Markdown({ content }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkCitations]} components={components}>
      {content}
    </ReactMarkdown>
  );
});
