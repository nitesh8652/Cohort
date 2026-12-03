# downbot

An AI chat app (Gemini, ChatGPT, Claude, …). This stage contains authentication only.

- `backend/` — Express + MongoDB auth API → see [backend/README.md](backend/README.md)
- `frontend/` — React + Vite + Tailwind + Redux Toolkit → see [frontend/README.md](frontend/README.md)

```bash
cd backend && cp .env.example .env && npm install && npm run dev
cd frontend && npm install && npm run dev
```
