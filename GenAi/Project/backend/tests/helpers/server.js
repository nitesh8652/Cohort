import { after } from "node:test";
import "./ai.js"; // must be in place before the app loads
import { addUser } from "./db.js";

/** Start the real app on a free port; it stops when the test file ends. */
export async function startApp() {
  const { default: app } = await import("../../src/app.js");
  const { signAccessToken } = await import("../../src/utils/jwt.js");
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  const request = (method, path, { body, token, cookie, ip = "10.0.0.1", signal } = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
      method,
      signal,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
        ...(token && { authorization: `Bearer ${token}` }),
        ...(cookie && { cookie }),
      },
      body: body && JSON.stringify(body),
    });

  /** A new signed-in user; each has their own message limit. */
  const signIn = () => {
    const user = addUser();
    return { user, token: signAccessToken({ id: user.id, email: user.email }) };
  };

  /** Send a chat message and read the whole reply. */
  const send = async (token, conversation, content = "Hello there, assistant", documents, model) => {
    const response = await request("POST", "/conversation", { token, body: { content, conversation: conversation?.id, documents, model } });
    const text = await response.text();
    if (!response.ok) return { status: response.status, ...JSON.parse(text) };
    const events = text.split("\n\n").filter(Boolean).map((line) => JSON.parse(line.slice("data: ".length)));
    return {
      status: response.status,
      conversationId: events[0].conversationId,
      statuses: events.filter((e) => "status" in e).map((e) => e.status),
      sources: events.findLast((e) => e.sources)?.sources,
      reply: events.map((e) => e.chunk ?? "").join(""),
      error: events.find((e) => e.error)?.error,
    };
  };

  return { request, signIn, send };
}
