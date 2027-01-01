import cookieParser from "cookie-parser";
import express from "express";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { notFound } from "./middleware/notFound.middleware.js";
import apiRoutes from "./routes/index.routes.js";

/**
 * Express application: middleware wiring and route mounting only.
 */
const app = express();

// Behind a reverse proxy, req.ip is the proxy's address unless Express is told
// how many proxies to trust, and the rate limits would treat everyone as one user.
if (env.TRUST_PROXY_HOPS > 0) app.set("trust proxy", env.TRUST_PROXY_HOPS);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
if (env.NODE_ENV !== "test") {
  app.use(
    morgan(env.NODE_ENV === "production" ? "combined" : "dev", {
      // Health checks and keep-alive requests come every few minutes and would fill the log.
      skip: (req) => req.originalUrl.startsWith("/api/v1/health"),
    }),
  );
}

app.use("/api/v1", apiRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
