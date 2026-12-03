import { configureStore } from "@reduxjs/toolkit";
import authReducer from "../features/auth/state/auth.slice.js";

/** Root Redux store. Each feature contributes its own slice from its state layer. */
export const store = configureStore({
  reducer: {
    auth: authReducer,
  },
});
