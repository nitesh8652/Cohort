import net from "node:net";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const BACKEND_URL = "http://localhost:5000";
const BACKEND_WAIT_MS = 15_000;

/** Resolve to whether something accepts connections at the backend's address. */
function isBackendUp() {
  const { hostname, port } = new URL(BACKEND_URL);
  return new Promise((resolve) => {
    const socket = net.connect({ host: hostname, port: Number(port) });
    const finish = (up) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

/**
 * Hold /api requests while the backend restarts (`node --watch` does so on every
 * save) instead of failing them. Nothing is sent until it is up, so this is safe
 * for POSTs too. After BACKEND_WAIT_MS the proxy reports its usual error.
 */
function waitForBackend() {
  return {
    name: "wait-for-backend",
    configureServer(server) {
      server.middlewares.use("/api", async (_req, _res, next) => {
        const deadline = Date.now() + BACKEND_WAIT_MS;
        while (!(await isBackendUp()) && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        next();
      });
    },
  };
}

// The dev server proxies /api to the Express backend, so the browser only ever
// talks to one origin: no CORS, and the SameSite=Strict refresh cookie just works.
export default defineConfig({
  plugins: [react(), tailwindcss(), waitForBackend()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: BACKEND_URL,
        changeOrigin: true,
      },
    },
  },
});
