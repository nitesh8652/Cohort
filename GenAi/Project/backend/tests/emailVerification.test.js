import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { db } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";
import { mailer } from "../src/services/email/mail.service.js";
import { MAX_ATTEMPTS } from "../src/services/auth/verification.service.js";

const { request, signIn } = await startApp();

/** Emails "sent" so far. */
let sent = [];
beforeEach(() => {
  sent = [];
  mock.method(mailer, "send", async (message) => void sent.push(message));
});

let count = 0;
async function register() {
  const n = ++count;
  const email = `verify${n}@example.com`;
  const response = await request("POST", "/auth/register", { ip: `10.9.0.${n}`, body: { name: "Test User", email, password: "secret123" } });
  const body = await response.json();
  return { email, response, body, token: body.data?.accessToken, user: db.users.find((u) => u.email === email) };
}
const codeIn = (message) => message.text.match(/\b(\d{6})\b/)[1];
const verify = (token, code) => request("POST", "/auth/verify-email", { token, body: { code } });
const resend = (token) => request("POST", "/auth/resend-verification", { token });
const wrong = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

describe("email verification", () => {
  it("emails a code at sign-up and blocks the app until it is entered", async () => {
    const { email, response, body, token } = await register();
    assert.equal(response.status, 201);
    assert.equal(body.data.user.emailVerified, false);
    assert.equal(body.data.emailSent, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, email);
    assert.match(sent[0].html, new RegExp(codeIn(sent[0])));

    const blocked = await request("GET", "/memory", { token });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, "EMAIL_NOT_VERIFIED");
    assert.equal((await request("GET", "/auth/me", { token })).status, 200);

    const ok = await verify(token, codeIn(sent[0]));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).data.user.emailVerified, true);
    assert.equal((await request("GET", "/memory", { token })).status, 200);
  });

  it("keeps accounts from before verification working", async () => {
    const { token } = signIn();
    assert.equal((await request("GET", "/memory", { token })).status, 200);
  });

  it("stores only a hash of the code", async () => {
    const { user } = await register();
    const stored = JSON.stringify(user.toObject());
    assert.ok(!stored.includes(codeIn(sent[0])));
  });

  it("allows a few wrong codes, then refuses even the right one", async () => {
    const { token } = await register();
    const code = codeIn(sent[0]);
    const first = await verify(token, wrong(code));
    assert.equal(first.status, 400);
    assert.match((await first.json()).message, new RegExp(`${MAX_ATTEMPTS - 1} tries left`));
    for (let i = 1; i < MAX_ATTEMPTS; i++) await verify(token, wrong(code));
    const locked = await verify(token, code);
    assert.equal(locked.status, 429);
    assert.match((await locked.json()).message, /new code/);
  });

  it("counts parallel guesses, so they can't get around the limit", async () => {
    const { token, user } = await register();
    const code = codeIn(sent[0]);
    await Promise.all(Array.from({ length: 20 }, () => verify(token, wrong(code))));
    assert.equal(user.emailVerification.attempts, MAX_ATTEMPTS);
    assert.equal((await verify(token, code)).status, 429);
  });

  it("refuses an expired code", async () => {
    const { token, user } = await register();
    user.emailVerification.expiresAt = new Date(Date.now() - 1000);
    const response = await verify(token, codeIn(sent[0]));
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /expired/);
  });

  it("sends a new code at most once a minute, and only the newest works", async () => {
    const { token, user } = await register();
    const tooSoon = await resend(token);
    assert.equal(tooSoon.status, 429);
    assert.match((await tooSoon.json()).message, /wait \d+ seconds/);

    user.emailVerification.sentAt = new Date(Date.now() - 61_000);
    assert.equal((await resend(token)).status, 200);
    assert.equal(sent.length, 2);
    const [oldCode, newCode] = sent.map(codeIn);
    if (oldCode !== newCode) assert.equal((await verify(token, oldCode)).status, 400);
    assert.equal((await verify(token, newCode)).status, 200);
    assert.equal((await resend(token)).status, 400); // already verified
  });

  it("still signs up when the email can't be sent, and lets the user ask again at once", async (t) => {
    t.mock.method(console, "error", () => {});
    mailer.send.mock.mockImplementation(async () => { throw new Error("Gmail is down"); });
    const { response, body, token } = await register();
    assert.equal(response.status, 201);
    assert.equal(body.data.emailSent, false);

    mailer.send.mock.mockImplementation(async (message) => void sent.push(message));
    assert.equal((await resend(token)).status, 200);
    assert.equal((await verify(token, codeIn(sent[0]))).status, 200);
  });

  it("rejects codes that aren't 6 digits", async () => {
    const { token } = await register();
    assert.equal((await verify(token, "12345")).status, 422);
    assert.equal((await verify(token, "abcdef")).status, 422);
  });
});
