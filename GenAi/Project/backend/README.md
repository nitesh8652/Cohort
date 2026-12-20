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

## Recall across chats

Messages are embedded with Cohere and searched with Atlas Vector Search, so `MONGODB_URI` must point to MongoDB Atlas
(or an Atlas local deployment). Run this once per database; it creates the vector index and embeds existing messages:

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

## Notes

- Written in JavaScript (not TypeScript); types are JSDoc typedefs in `src/types/` (`types/api.js` holds the `req.user` augmentation).
- `services/` is reserved for third-party integrations (email, S3, payments, OAuth) and is intentionally empty.
