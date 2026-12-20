import { useCallback, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { deleteConversation, listConversations, renameConversation } from "../api/chat.api.js";
import {
  conversationRemoved,
  conversationRenamed,
  conversationsFailed,
  conversationsLoaded,
  conversationsLoading,
  selectConversations,
  selectConversationsStatus,
} from "../state/chat.slice.js";

/** The sidebar's conversation list, loaded once per session, plus renaming and deleting. */
export function useConversations() {
  const dispatch = useDispatch();
  const conversations = useSelector(selectConversations);
  const status = useSelector(selectConversationsStatus);

  useEffect(() => {
    if (status !== "idle") return;
    dispatch(conversationsLoading());
    listConversations()
      .then((list) => dispatch(conversationsLoaded(list)))
      .catch(() => dispatch(conversationsFailed()));
  }, [dispatch, status]);

  /** Rejects if the server could not rename it. */
  const rename = useCallback(
    async (conversationId, title) => {
      const saved = await renameConversation(conversationId, title);
      dispatch(conversationRenamed({ _id: conversationId, title: saved }));
    },
    [dispatch],
  );

  /** Rejects if the server could not delete it. */
  const remove = useCallback(
    async (conversationId) => {
      try {
        await deleteConversation(conversationId);
      } catch (error) {
        // 404: already deleted elsewhere, so just drop it from the list.
        if (error?.response?.status !== 404) throw error;
      }
      dispatch(conversationRemoved(conversationId));
    },
    [dispatch],
  );

  return { conversations, status, rename, remove };
}
