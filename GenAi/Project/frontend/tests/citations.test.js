import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { citedPages, readableContent } from "../src/features/chat/lib/citations.js";

const vite = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { middlewareMode: true, ws: false },
  appType: "custom",
  logLevel: "error",
  cacheDir: "node_modules/.vite-citations-test", // test files run at the same time and would fight over one cache
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());

const { MessageItem } = await vite.ssrLoadModule("/src/features/chat/ui/components/MessageItem.jsx");
const source = (number, pageNumber, fields) => ({
  number, pageNumber, document: "d1", fileName: "lease.pdf", unit: "page", excerpt: "Text", ...fields,
});
const render = (content, sources) =>
  renderToStaticMarkup(createElement(MessageItem, { message: { id: "1", role: "assistant", content, sources }, isLast: true }));
const labels = (html) => [...html.matchAll(/aria-label="Open ([^"]+)"/g)].map((m) => m[1]);

it("files are shown with the message they were sent with", () => {
  const message = { id: "1", role: "user", content: "Hi", files: [{ document: "d1", fileName: "lease.pdf" }] };
  assert.deepEqual(labels(renderToStaticMarkup(createElement(MessageItem, { message }))), ["lease.pdf"]);
});

describe("citations", () => {
  it("are shown as pages, in the text and once each below it", () => {
    const html = render("**30 days** [2]. Rent [1, 3].", [source(1, 2), source(2, 7), source(3, 2)]);
    assert.deepEqual(labels(html), ["lease.pdf, p. 7", "lease.pdf, p. 2", "lease.pdf, p. 2", "lease.pdf, p. 7"]);
    assert.doesNotMatch(html, /\[2\]/);
  });

  it("leave made-up numbers, code, links and ordinary replies alone", () => {
    const sources = [source(1, 2)];
    assert.deepEqual(labels(render("No [9], `a[1]`, [1](https://example.com)\n\n```js\na[1]\n```", sources)), []);
    assert.match(render("See [1].", undefined), /See \[1\]\./);
  });

  it("are written out when copied", () => {
    const sources = [source(1, 2), source(2, 4, { fileName: "deck.pptx", unit: "slide", document: "d2" })];
    assert.equal(
      readableContent("A [1]. B [1][2]. `x[1]` [7]", sources),
      "A (lease.pdf, p. 2). B (lease.pdf, p. 2)(deck.pptx, slide 4). `x[1]` [7]",
    );
    assert.deepEqual(citedPages("B [2]", sources).map((s) => s.number), [2]);
  });
});
