import { refreshSession } from "../features/auth/api/auth.api.js";
import { selectAccessToken, sessionEnded, sessionStarted } from "../features/auth/state/auth.slice.js";
import { configureAuthHandlers } from "../shared/api/httpClient.js";

/**
 * Connect the shared HTTP client to the auth session held in Redux.
 * @param {import("./store.js").store} store
 */
export function setupHttpClient(store) {
  configureAuthHandlers({
    getAccessToken: () => selectAccessToken(store.getState()),
    refreshAccessToken: async () => {
      const session = await refreshSession();
      store.dispatch(sessionStarted(session));
      return session.accessToken;
    },
    onSessionExpired: () => store.dispatch(sessionEnded()),
  });
}
