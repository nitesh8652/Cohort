# downbot — backend

Express 5 + MongoDB (Mongoose) authentication API, JavaScript ESM, Node.js 20+.
JWT access tokens (15 min, returned in `data`) and rotating refresh tokens (7 days, httpOnly cookie, persisted on the user).

```
routes -> controller -> DAO -> model
```

## Run

```bash
cp .env.example .env      # set MONGODB_URI and two different long random secrets
npm install
npm run dev               # node --watch, http://localhost:5000
npm start                 # production
```

## Tests

```bash
npm test                  # also available in ../frontend
```

Uses Node's built-in test runner. The real app runs over HTTP; only MongoDB, the AI models and Tavily are faked
(`tests/helpers/`). No `.env`, database or network is needed, and real API keys are never used.

## Rate limits

| Route | Limit |
|---|---|
| `POST /auth/login` | 5 failed attempts per account and IP, 20 per IP, every 15 minutes |
| `POST /auth/register` | 10 attempts per IP per hour |
| `POST /conversation` | 10 messages per user per minute |
| `POST /documents` | 20 uploads per user per hour |

**Behind a reverse proxy** (Render, Railway, Nginx, ...) set `TRUST_PROXY_HOPS` to the number of proxies in front of the
server, usually `1`. Without it all users appear to share one IP, so one person's failed logins can block everyone. Leave it
unset when there is no proxy: clients could then fake their IP and avoid the limits.

Counts are kept in memory: they reset on restart, and each server process counts separately.

## Recall across chats

Messages are embedded with Cohere and searched with Atlas Vector Search, so `MONGODB_URI` must point to MongoDB Atlas
(or an Atlas local deployment). Run this once per database; it creates the vector indexes (messages and document chunks) and embeds existing messages:

```bash
npm run setup:recall
```

On a plain MongoDB server the chat still works. Broad questions ("what were we working on recently") are answered from the
summaries of recent chats there too; only the search for specific messages needs Atlas.

## Frontend proxy (no CORS)

The React app calls relative `/api/...` URLs and Vite forwards them, so the browser sees one origin:

```js
// frontend/vite.config.js
server: {
  proxy: { "/api": { target: "http://localhost:5000", changeOrigin: true } },
}
```

## Response envelope

```json
{ "success": true,  "message": "…", "data": {} }
{ "success": false, "message": "…", "errors": [{ "field": "email", "message": "…" }] }
```

`data` is always present on success; `errors` is always present (possibly `[]`) on failure; `stack` only outside production.

## Endpoints — `/api/v1/auth`

### `POST /register`
```json
// request
{ "name": "Ada Lovelace", "email": "ada@example.com", "password": "secret123" }
// 201 + Set-Cookie: refreshToken=…; HttpOnly; SameSite=Strict; Path=/api/v1/auth
{ "success": true, "message": "Registration successful",
  "data": { "user": { "id": "…", "name": "Ada Lovelace", "email": "ada@example.com", "createdAt": "…", "updatedAt": "…" },
            "accessToken": "eyJ…" } }
// 422
{ "success": false, "message": "Validation failed",
  "errors": [{ "field": "password", "message": "Password must contain at least one number" }] }
// 409
{ "success": false, "message": "Email already registered",
  "errors": [{ "field": "email", "message": "An account with this email already exists" }] }
```

### `POST /login`
```json
// request
{ "email": "ada@example.com", "password": "secret123" }
// 200 + Set-Cookie
{ "success": true, "message": "Login successful", "data": { "user": { … }, "accessToken": "eyJ…" } }
// 401 (unknown email and wrong password look identical)
{ "success": false, "message": "Invalid credentials", "errors": [] }
```

### `POST /refresh`
Uses the `refreshToken` cookie, which must exactly match the stored token. Rotates both tokens.
```json
// 200 + new Set-Cookie
{ "success": true, "message": "Token refreshed", "data": { "user": { … }, "accessToken": "eyJ…" } }
// 401
{ "success": false, "message": "Invalid refresh token", "errors": [] }
```

### `POST /logout`
Revokes the stored refresh token and clears the cookie. Idempotent.
```json
{ "success": true, "message": "Logged out", "data": null }
```

### `GET /me`
Header `Authorization: Bearer <accessToken>`.
```json
// 200
{ "success": true, "message": "Current user", "data": { "user": { … } } }
// 401
{ "success": false, "message": "Token expired", "errors": [] }
```

## Endpoints — `/api/v1/documents`

Both need `Authorization: Bearer <accessToken>`.

### `POST /`
`multipart/form-data` with one PDF of at most 3 MB in the field `file`. The type is checked by name, MIME type and content.
```json
// 202: saved, and processed in the background
{ "success": true, "message": "Document uploaded and processing",
  "data": { "document": { "id": "…", "fileName": "report.pdf", "mimeType": "application/pdf", "size": 48213, "status": "processing",
                          "error": null, "pageCount": 0, "chunkCount": 0, "createdAt": "…" } } }
// 413 over 3 MB · 415 not a PDF · 422 no file
{ "success": false, "message": "File must be at most 3 MB", "errors": [{ "field": "file", "message": "File must be at most 3 MB" }] }
```

### `GET /:documentId`
The same `document`. Poll it until `status` is `ready`, or `failed` with the reason in `error`.

### Processing
Text is extracted page by page and split into chunks of about 300 to 500 tokens (shorter if the page is), overlapping by up to
50. A chunk never spans two pages. Each is embedded with Cohere and stored in `documentchunks` with its text, `document`,
`user`, `fileName` and `pageNumber`. Scanned pages have no text and are not supported.

Files are saved in `backend/uploads`, or in `UPLOAD_DIR` if set; on hosts with a temporary disk, point it at a persistent one.
Processing runs in the server process: documents interrupted by a restart are marked `failed` at the next start, so run only
one server process per database.

## Notes

- Written in JavaScript (not TypeScript); types are JSDoc typedefs in `src/types/` (`types/api.js` holds the `req.user` augmentation).
- `services/` is reserved for third-party integrations (email, S3, payments, OAuth) and is intentionally empty.
