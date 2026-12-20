import { createSlice } from "@reduxjs/toolkit";
import { sessionEnded } from "../../auth/state/auth.slice.js";

/**
 * Chat state layer — the sidebar's conversation list. Messages for the open
 * conversation live in the `useChat` hook.
 */
const initialState = {
  /** @type {import("../api/chat.api.js").Conversation[]} */
  conversations: [],
  /** @type {"idle" | "loading" | "ready" | "error"} */
  status: "idle",
};

const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    conversationsLoading(state) {
      state.status = "loading";
    },
    conversationsLoaded(state, action) {
      state.conversations = action.payload;
      state.status = "ready";
    },
    conversationsFailed(state) {
      state.status = "error";
    },
    /** Add a conversation, or move an existing one to the top. */
    conversationTouched(state, action) {
      const { _id, title } = action.payload;
      const existing = state.conversations.find((c) => c._id === _id);
      const rest = state.conversations.filter((c) => c._id !== _id);
      state.conversations = [
        { ...existing, _id, title: title ?? existing?.title ?? "New conversation", lastUpdated: new Date().toISOString() },
        ...rest,
      ];
    },
    /** Change a title, keeping the conversation's place in the list. */
    conversationRenamed(state, action) {
      const conversation = state.conversations.find((c) => c._id === action.payload._id);
      if (conversation) conversation.title = action.payload.title;
    },
    conversationRemoved(state, action) {
      state.conversations = state.conversations.filter((c) => c._id !== action.payload);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(sessionEnded, () => initialState);
  },
});

export const {
  conversationsLoading,
  conversationsLoaded,
  conversationsFailed,
  conversationTouched,
  conversationRenamed,
  conversationRemoved,
} = chatSlice.actions;
export default chatSlice.reducer;

export const selectConversations = (state) => state.chat.conversations;
export const selectConversationsStatus = (state) => state.chat.status;
