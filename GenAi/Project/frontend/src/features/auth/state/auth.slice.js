import { createSlice } from "@reduxjs/toolkit";

/**
 * Auth state layer — pure, synchronous Redux state. API calls live in the
 * hooks layer, which dispatches these actions.
 *
 * status:
 *  - "idle"            nothing checked yet
 *  - "checking"        restoring a session from the refresh cookie
 *  - "authenticated"   user + access token in memory
 *  - "unauthenticated" no valid session
 *
 * The access token lives only in memory; the refresh token is an httpOnly
 * cookie the browser manages.
 */
const initialState = {
  /** @type {import("../api/auth.api.js").PublicUser | null} */
  user: null,
  /** @type {string | null} */
  accessToken: null,
  /** @type {"idle" | "checking" | "authenticated" | "unauthenticated"} */
  status: "idle",
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    sessionCheckStarted(state) {
      state.status = "checking";
    },
    sessionStarted(state, action) {
      state.user = action.payload.user;
      state.accessToken = action.payload.accessToken;
      state.status = "authenticated";
    },
    userUpdated(state, action) {
      state.user = action.payload;
    },
    sessionEnded(state) {
      state.user = null;
      state.accessToken = null;
      state.status = "unauthenticated";
    },
  },
});

export const { sessionCheckStarted, sessionStarted, userUpdated, sessionEnded } = authSlice.actions;
export default authSlice.reducer;

export const selectAuthUser = (state) => state.auth.user;
export const selectAccessToken = (state) => state.auth.accessToken;
export const selectAuthStatus = (state) => state.auth.status;
export const selectIsAuthenticated = (state) => state.auth.status === "authenticated";
