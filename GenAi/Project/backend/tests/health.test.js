import assert from "node:assert/strict";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import { database } from "../src/config/db.js";
import { startApp } from "./helpers/server.js";
import { KEEP_ALIVE_INTERVAL_MS, startKeepAlive } from "../src/services/keepAlive.service.js";

const { request } = await startApp();

describe("health route", () => {
  it("needs no sign-in, and reports a missing database with 503", async () => {
    const response = await request("GET", "/health");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual((await response.json()).data, { status: "degraded", database: "disconnected" });
  });

  it("answers 200 while the database is connected", async (t) => {
    t.mock.method(database, "isConnected", () => true);
    const response = await request("GET", "/health");
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.status, "ok");
    assert.equal(data.database, "connected");
    assert.equal(typeof data.uptime, "number");
  });
});

/** A stand-in for the public address, counting requests by path. */
async function startTarget(status = 200) {
  const paths = [];
  const server = createServer((req, res) => {
    paths.push(req.url);
    res.statusCode = status;
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { paths, baseUrl: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Let a request started by a timer finish. */
const settle = () => new Promise((resolve) => setImmediate(resolve)).then(() => new Promise((r) => setTimeout(r, 50)));

describe("keep-alive", () => {
  it("does nothing without an address", (t) => {
    const fetch = t.mock.method(globalThis, "fetch");
    t.mock.timers.enable({ apis: ["setInterval"] });
    const stop = startKeepAlive({ baseUrl: undefined });
    t.mock.timers.tick(KEEP_ALIVE_INTERVAL_MS * 3);
    stop();
    assert.equal(fetch.mock.callCount(), 0);
  });

  it("requests the health route every 2 minutes until stopped, and keeps going after a failure", async (t) => {
    t.mock.method(console, "log", () => {});
    const errors = t.mock.method(console, "error", () => {});
    const target = await startTarget(503);
    t.after(target.close);
    t.mock.timers.enable({ apis: ["setInterval"] });
    const stop = startKeepAlive({ baseUrl: target.baseUrl });

    t.mock.timers.tick(KEEP_ALIVE_INTERVAL_MS - 1);
    await settle();
    assert.equal(target.paths.length, 0);

    t.mock.timers.tick(1);
    await settle();
    t.mock.timers.tick(KEEP_ALIVE_INTERVAL_MS);
    await settle();
    assert.deepEqual(target.paths, ["/api/v1/health", "/api/v1/health"]);
    assert.equal(errors.mock.callCount(), 2); // each 503 is logged, and the next request still goes

    stop();
    t.mock.timers.tick(KEEP_ALIVE_INTERVAL_MS * 2);
    await settle();
    assert.equal(target.paths.length, 2);
  });

  it("logs a request that can't connect instead of throwing", async (t) => {
    t.mock.method(console, "log", () => {});
    const errors = t.mock.method(console, "error", () => {});
    t.mock.timers.enable({ apis: ["setInterval"] });
    const stop = startKeepAlive({ baseUrl: "http://127.0.0.1:1" });
    t.mock.timers.tick(KEEP_ALIVE_INTERVAL_MS);
    for (let i = 0; i < 20 && errors.mock.callCount() === 0; i++) await settle();
    stop();
    assert.match(String(errors.mock.calls[0].arguments[0]), /keep-alive.*failed/);
  });
});
