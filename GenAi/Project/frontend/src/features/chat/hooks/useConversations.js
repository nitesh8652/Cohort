import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { listConversations } from "../api/chat.api.js";
import {
  conversationsFailed,
  conversationsLoaded,
  conversationsLoading,
  selectConversations,
  selectConversationsStatus,
} from "../state/chat.slice.js";

/** Load the sidebar's conversation list once per session. */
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

  return { conversations, status };
}
