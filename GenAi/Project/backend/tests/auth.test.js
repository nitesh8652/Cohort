import assert from "node:assert/strict";
import { describe, it } from "node:test";
import jwt from "jsonwebtoken";
import { db } from "./helpers/db.js";
import { startApp } from "./helpers/server.js";

const { request } = await startApp();
const PASSWORD = "secret123";

let count = 0;
/** Register a new user, each from a new IP address. */
async function register() {
  const n = ++count;
  const email = `user${n}@example.com`;
  const response = await request("POST", "/auth/register", {
    ip: `10.1.0.${n}`, body: { name: "Test User", email, password: PASSWORD },
  });
  const setCookie = response.headers.get("set-cookie");
  return { email, response, setCookie, cookie: setCookie?.split(";")[0], body: await response.json() };
}
const login = (email, password, ip) => request("POST", "/auth/login", { ip, body: { email, password } });
const me = (token) => request("GET", "/auth/me", { token });

async function statuses(times, send) {
  const result = [];
  for (let i = 0; i < times; i++) result.push((await send(i)).status);
  return result;
}

describe("accounts", () => {
  it("store a hash and never return secrets", async () => {
    const { email, response, setCookie, body } = await register();
    assert.equal(response.status, 201);
    const stored = db.users.find((user) => user.email === email);
    assert.match(stored.password, /^\$2[aby]\$/);
    assert.deepEqual(Object.keys(body.data.user).sort(), ["createdAt", "email", "emailVerified", "id", "name", "updatedAt"]);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
  });

  it("reject weak passwords", async () => {
    for (const password of ["short1", "onlyletters", "12345678"]) {
      const response = await request("POST", "/auth/register", {
        ip: "10.2.0.1", body: { name: "Test", email: "weak@example.com", password },
      });
      assert.equal(response.status, 422, password);
    }
  });

  it("answer the same for an unknown email and a wrong password", async () => {
    const { email } = await register();
    const [wrong, unknown] = [await login(email, "wrong", "10.2.0.2"), await login("nobody@example.com", "wrong", "10.2.0.2")];
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal((await wrong.json()).message, (await unknown.json()).message);
  });
});

describe("tokens", () => {
  it("accept a valid access token only", async () => {
    const { body, cookie } = await register();
    const { id, email } = body.data.user;
    assert.equal((await me(body.data.accessToken)).status, 200);
    assert.equal((await me()).status, 401);
    assert.equal((await me(cookie.split("=")[1])).status, 401, "refresh token used as access token");
    assert.equal((await me(jwt.sign({ id, email }, "other-secret"))).status, 401, "forged");
    const expired = jwt.sign({ id, email }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: -1 });
    assert.equal((await me(expired)).status, 401, "expired");
  });

  it("make each refresh token work once", async () => {
    const { cookie } = await register();
    assert.equal((await request("POST", "/auth/refresh", { cookie })).status, 200);
    assert.equal((await request("POST", "/auth/refresh", { cookie })).status, 401);
  });

  it("stop working after logout", async () => {
    const { cookie } = await register();
    await request("POST", "/auth/logout", { cookie });
    assert.equal((await request("POST", "/auth/refresh", { cookie })).status, 401);
  });
});

describe("rate limits", () => {
  it("block an account after 5 wrong passwords, but only from that IP", async () => {
    const { email } = await register();
    assert.deepEqual(await statuses(6, () => login(email, "wrong", "10.3.0.1")), [401, 401, 401, 401, 401, 429]);
    assert.equal((await login(email, PASSWORD, "10.3.0.1")).status, 429);
    assert.equal((await login(email, PASSWORD, "10.3.0.2")).status, 200);
  });

  it("can't be beaten by sending guesses at the same time", async () => {
    const { email } = await register();
    const responses = await Promise.all(Array.from({ length: 15 }, () => login(email, "wrong", "10.3.0.3")));
    assert.equal(responses.filter((r) => r.status === 401).length, 5);
  });

  it("block an IP after 20 wrong passwords across accounts", async () => {
    const result = await statuses(21, (i) => login(`victim${i}@example.com`, "wrong", "10.3.0.4"));
    assert.deepEqual(result, [...Array(20).fill(401), 429]);
  });

  it("don't count successful logins", async () => {
    const { email } = await register();
    assert.deepEqual(await statuses(7, () => login(email, PASSWORD, "10.3.0.5")), Array(7).fill(200));
  });

  it("allow 10 sign-ups an hour from one IP, not counting typos", async () => {
    const signUp = (email, password) =>
      request("POST", "/auth/register", { ip: "10.3.0.6", body: { name: "Bulk", email, password } });
    assert.deepEqual(await statuses(3, () => signUp("typo@example.com", "short")), [422, 422, 422]);
    const result = await statuses(11, (i) => signUp(`bulk${i}@example.com`, PASSWORD));
    assert.deepEqual(result, [...Array(10).fill(201), 429]);
  });
});
