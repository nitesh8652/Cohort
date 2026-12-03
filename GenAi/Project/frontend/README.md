# downbot — frontend

React 19 + Vite, Tailwind CSS v4, Redux Toolkit, React Router, Axios.

```bash
npm install
npm run dev      # http://localhost:5173, /api proxied to http://localhost:5000
npm run build
```

## Architecture

Each feature owns four layers:

```
src/features/<feature>/
  api/     Axios calls to the backend (auth.api.js)
  state/   Redux slice — pure synchronous state (auth.slice.js)
  hooks/   State management + API calling; the only layer that uses both (useAuth, useLoginForm, …)
  ui/      pages/ and components/ — render only, behaviour comes from hooks
```

Shared building blocks live in `src/shared/` (`api/httpClient.js`, `ui/Button.jsx`, …); app wiring lives in `src/app/`.

## Session model

- The access token lives only in Redux memory; the refresh token is an httpOnly cookie.
- On load, `useSessionBootstrap` calls `/auth/refresh` to restore the session.
- The HTTP client attaches `Authorization: Bearer …`, and on a 401 it refreshes once and retries. Concurrent refreshes share one request because the server rotates the token.
