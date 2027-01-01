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
| `POST /conversation`, GPT-5.4 mini | 10 messages per user per day, questions and replies each counting as one (`GPT_DAILY_MESSAGES`) |
| `POST /conversation`, Command A+ | 10,000 tokens per user per day (`COMMAND_DAILY_TOKENS`) |
| `POST /documents` | 20 uploads per user per hour |

**Behind a reverse proxy** (Render, Railway, Nginx, ...) set `TRUST_PROXY_HOPS` to the number of proxies in front of the
server, usually `1`. Without it all users appear to share one IP, so one person's failed logins can block everyone. Leave it
unset when there is no proxy: clients could then fake their IP and avoid the limits.

Counts are kept in memory: they reset on restart, and each server process counts separately. The daily limits are the exception:
they are kept in the `usages` collection and start again at midnight in India.

Daily tokens count only the text the user sees: their message and the reply. Instructions, history and file text are billed by OpenAI
too, often several times as much, so also set a spending limit in the OpenAI dashboard. A reply is at most 3,000 tokens.

When a limit is reached the answer is a 429 with `"code": "MODEL_LIMIT"`, and nothing is saved. The client then offers the other
model, but never switches by itself, as that sends the text to another company. The same code is used when Cohere refuses because all users together
reached its limit. `GET /conversation/models` gives what each user has used, and `resetsAt`.

## Chat model

The user chooses the model that writes the replies in the message box: OpenAI's `gpt-5.4-mini-2026-03-17`, offered and used by
default when `OPEN_AI_API_KEY` is set, or Cohere's `command-a-plus-05-2026`. `GET /conversation/models` lists them as `{ id, name }`,
the default first, and `POST /conversation` takes the `id` as `model`. They are set up in `src/services/ai/main.service.js`. `COHERE_KEY` is needed
either way, for embeddings, reranking and scans. Titles and summaries use Groq.

## Email verification

New accounts get a 6-digit code by email, valid for 10 minutes. Until it's entered, every route answers 403 with
`"code": "EMAIL_NOT_VERIFIED"`, except `GET /auth/me`, `POST /auth/verify-email` (`{ "code": "123456" }`),
`POST /auth/resend-verification`, refresh and logout. Accounts from before verification count as verified.

- Each code allows 5 guesses; after that, the user asks for a new one. New codes at most once a minute and 5 an hour.
- Only a keyed hash of the code is stored (`emailVerification` on the user, not loaded by default).
- `POST /auth/register` also returns `emailSent`. If sending failed, the user is still signed up and can ask again at once.

Emails go through Gmail with Nodemailer. Set `GMAIL_USER` (the address) and `GMAIL_APP_PASSWORD`: turn on 2-Step
Verification in the Google account, then create one at https://myaccount.google.com/apppasswords. Gmail sends about 500
emails a day. Both are required in production; without them, in development, each email is printed in the server log.

## Deploying on Render

- Set the **Health Check Path** to `/api/v1/health`. It needs no sign-in and answers 200 while the database is connected,
  503 otherwise.
- Set `TRUST_PROXY_HOPS=1` (see Rate limits).
- **Keep-alive:** a free Render service sleeps after 15 minutes without requests, and the next visitor then waits up to a minute.
  So the server requests its own `/api/v1/health` every 2 minutes. It uses `RENDER_EXTERNAL_URL`, which Render sets, so
  there is nothing to set up; `KEEP_ALIVE_URL` overrides it. It must be the public address: requests to `localhost` don't
  count. Locally neither is set, so it does nothing.
- A free plan has 750 instance hours a month for all your free services together. One that never sleeps uses about 744.
- A restart or redeploy still means a short wait. The free disk is emptied on every restart, so without a persistent disk
  (`UPLOAD_DIR`) uploaded files are lost.

## Recall across chats

Messages are embedded with Cohere and searched with Atlas Vector Search, so `MONGODB_URI` must point to MongoDB Atlas
(or an Atlas local deployment). Run this once per database; it creates the search indexes (one for messages, two for document chunks) and embeds existing messages. Run it
again after an update that adds an index. The three indexes are the most a free Atlas cluster allows:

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

All need `Authorization: Bearer <accessToken>`.

### `POST /`
`multipart/form-data` with one file in the field `file`: `.docx`, `.pptx`, `.xlsx`, `.csv`, `.txt` or `.md` of at most 2 MB, or
`.pdf`, `.jpg`, `.png` or `.webp` of at most 10 MB.
The type is checked by name, MIME type and content. Old `.doc`, `.ppt` and `.xls` files must be saved in the newer format first.
```json
// 202: saved, and processed in the background
{ "success": true, "message": "Document uploaded and processing",
  "data": { "document": { "id": "…", "fileName": "report.pdf", "mimeType": "application/pdf", "size": 48213, "status": "processing",
                          "error": null, "unit": "page", "pageCount": 0, "chunkCount": 0, "createdAt": "…" } } }
// 413 too large · 415 unsupported type · 422 no file
{ "success": false, "message": "File must be at most 2 MB", "errors": [{ "field": "file", "message": "File must be at most 2 MB" }] }
```

### `GET /:documentId`
The same `document`. Poll it until `status` is `ready`, or `failed` with the reason in `error`.

### `GET /:documentId/file`
The original file, as a download.

### `DELETE /:documentId`
Deletes the file, its record and its chunks, and removes it from its chat. Deleting a chat deletes its files too.

### Processing
Text is extracted page by page and split into chunks of about 300 to 500 tokens (shorter if the page is), overlapping by up to
50. A chunk never spans two pages. Table rows are never cut unless one is longer than a chunk, and a chunk that starts inside a
table repeats the column names. PDF tables are rebuilt from the position of the text, and blank cells are written as `(blank)`. Each is embedded with Cohere and stored in `documentchunks` with its text, `document`,
`user`, `fileName`, `unit` and `pageNumber`. 

Images and scanned PDF pages are read with Cohere Parse (`parse-v5.1`), which costs $1 per 1,000 pages. A PDF page counts as
scanned when it has little text and images cover much of it; at most 100 such pages per file. Pictures are described in words.

`unit` says what `pageNumber` counts: `page` for PDFs, `slide` for PowerPoint, and `section` (up to 4,000 characters) for text
files and spreadsheets. A Word file has no fixed pages: it uses the page breaks Word saved in it, which can differ slightly on another computer,
or sections if there are none, as in files exported from Google Docs.

Each spreadsheet row becomes a line that repeats the column names, like `Sales, row 12 — Region: North; Revenue: 120`, so it makes
sense in any chunk. The names come from the first row with several cells, unless it holds amounts. Formulas give their last saved result.

Files are saved in `backend/uploads`, or in `UPLOAD_DIR` if set; on hosts with a temporary disk, point it at a persistent one.
Processing runs in the server process: documents interrupted by a restart are marked `failed` at the next start, so run only
one server process per database.

## Chat with documents

`POST /api/v1/conversation` takes `documents`, a list of ids of `ready` documents to attach to the chat. They stay in that chat
(at most 5, and a document is in one chat only); `GET /conversation/:conversationId/documents` lists them.

The model gets two tools, only in chats with files: `searchDocuments` finds excerpts and `readDocumentPages` reads
pages in order. Both see only the files of the chat. The model cites excerpts by number, and the server knows the page of each:

```json
// in the event stream, before the text that cites them
{ "sources": [{ "number": 1, "document": "…", "fileName": "lease.pdf", "unit": "page", "pageNumber": 3, "excerpt": "…" }] }
{ "chunk": "The notice period is 30 days [1]." }
```

`searchDocuments` is a hybrid search: Atlas Vector Search finds text by meaning, and Atlas Search finds exact names and codes.
The two rankings are merged by place, and Cohere Rerank picks the best 8 of up to 50 excerpts. If one search or the reranker
fails, the rest carries on without it. Without the `document_chunk_text` index, only the vector search finds anything.

**Web searches in chats with files need the user's permission.** Such a chat holds private data (memory and files) and text that
others may have written to trick the model, and a search text could carry that data out. The stream asks with the full search text,
and waits up to 2 minutes for `POST /conversation/approvals/:approvalId` with `{ "allow": true }` or `false`:

```json
{ "approvals": [{ "id": "…", "query": "average notice period Germany" }] }   // all open questions; [] once answered
```

Open questions are kept in memory, so this too needs a single server process. In every chat the model gets only plain search from
Tavily with nothing but a search text, not the other tools of its server, which can open any address.

While a tool runs, the stream says so with `{ "status": "Searching lease.pdf…" }`, and with `{ "status": null }` once none is running.

A user message keeps the files sent with it in `message.files`, and a reply the sources it cites in `message.sources`. Once a chat has used a file, it can no longer save memory, as
the file could contain text written to trick the model.

With Cohere as the chat model, a question about a file takes about 5 Cohere calls. A trial key allows 20 chat calls and 10 reranks a minute, and 1,000 calls
a month. A production key does not raise this for Command A+: Cohere's sales team has to.

## Endpoints — `/api/v1/memory`

The user's long-term memory: up to 100 separate facts of at most 300 characters, sent to the model with every message. The user
edits them on the memory page, and the model with its `saveFact`, `updateFact` and `deleteFact` tools. Each change touches one
fact, so two chats can't overwrite each other. All need `Authorization: Bearer <accessToken>`.

| Route | |
|---|---|
| `GET /` | `facts`, newest first, and `removed`: those the model deleted in the last 30 days |
| `POST /` | Add `{ "text": "…" }`. 409 if it is already there or the memory is full |
| `PATCH /:factId` | Change the text. Its earlier versions are deleted |
| `DELETE /:factId` | Delete it for good |
| `POST /:factId/restore` | Bring back a removed fact |

```json
// a fact; `history` holds up to 5 versions that the model replaced, oldest first
{ "id": "…", "text": "User lives in Delhi.", "savedAt": "…", "savedBy": "assistant", "chat": { "id": "…", "title": "Moving" },
  "history": [{ "text": "User lives in Pune.", "savedAt": "…", "savedBy": "user", "chat": null }], "removedAt": null }
```

Memory used to be one text for each user, in `contexts`. It is divided into facts when the user next opens a chat or the memory
page. The old text stays in the database.

## Notes

- Written in JavaScript (not TypeScript); types are JSDoc typedefs in `src/types/` (`types/api.js` holds the `req.user` augmentation).
- `services/` is reserved for third-party integrations (email, S3, payments, OAuth) and is intentionally empty.
