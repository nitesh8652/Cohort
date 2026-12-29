import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useMatch, useNavigate } from "react-router";
import { MenuIcon, PlusIcon } from "../../../../shared/ui/Icons.jsx";
import { LogoMark } from "../../../../shared/ui/Logo.jsx";
import { Spinner } from "../../../../shared/ui/Spinner.jsx";
import { selectAuthUser } from "../../../auth/state/auth.slice.js";
import { useAttachments } from "../../hooks/useAttachments.js";
import { useChat } from "../../hooks/useChat.js";
import { useConversations } from "../../hooks/useConversations.js";
import { useModels } from "../../hooks/useModels.js";
import { Composer } from "../components/Composer.jsx";
import { MessageItem } from "../components/MessageItem.jsx";
import { Sidebar } from "../components/Sidebar.jsx";

const SIDEBAR_KEY = "downbot-sidebar";
const DESKTOP_QUERY = "(min-width: 768px)";

const SUGGESTIONS = [
  { label: "Write", prompt: "Help me write a friendly follow-up email after a job interview." },
  { label: "Learn", prompt: "Explain how HTTPS works, step by step, in plain language." },
  { label: "Code", prompt: "Write a JavaScript debounce function and explain how it works." },
  { label: "Plan", prompt: "Plan a relaxed 3-day trip to Goa with food recommendations." },
];

function greeting() {
  const hour = new Date().getHours();
  if (hour < 5) return "Burning the midnight oil";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/**
 * `/` and `/chat/:conversationId` — the chat workspace: sidebar of past chats,
 * the conversation, and the composer. One component serves both routes so a
 * new chat keeps streaming while the URL changes to its id.
 */
export default function ChatPage() {
  const navigate = useNavigate();
  const match = useMatch("/chat/:conversationId");
  const conversationId = match?.params.conversationId ?? null;

  const user = useSelector(selectAuthUser);
  const { conversations, status, rename, remove } = useConversations();
  const files = useAttachments(conversationId);
  const { messages, loadStatus, isStreaming, send, stop } = useChat(conversationId, {
    onCreated: (id) => navigate(`/chat/${id}`),
    onAccepted: files.setChatId,
    onRejected: files.giveBack,
    // Give the text back for editing. Wait a frame: a new chat swaps composers.
    onUnsent: (text) => requestAnimationFrame(() => composerRef.current?.setText(text)),
    onLimit: (model, message) => models.refuse(model, message),
  });
  const models = useModels(isStreaming);

  // --- Sidebar: open by default on desktop (remembered), closed on mobile.
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [desktopOpen, setDesktopOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== "closed");
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarExpanded = isDesktop ? desktopOpen : mobileOpen;

  const toggleSidebar = () => {
    if (isDesktop) {
      setDesktopOpen((open) => {
        localStorage.setItem(SIDEBAR_KEY, open ? "closed" : "open");
        return !open;
      });
    } else {
      setMobileOpen((open) => !open);
    }
  };

  const composerRef = useRef(/** @type {{ focus: () => void, setText: (t: string) => void } | null} */ (null));

  const startNewChat = useCallback(() => {
    setMobileOpen(false);
    navigate("/");
    requestAnimationFrame(() => composerRef.current?.focus());
  }, [navigate]);

  const handleDelete = async (id) => {
    await remove(id);
    if (id === conversationId) navigate("/", { replace: true });
  };

  // --- Keep the view pinned to the newest text unless the reader scrolled up.
  const scrollRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const pinnedRef = useRef(true);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const scrollToEnd = useCallback(() => {
    const el = scrollRef.current;
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight;
  }, []);

  useLayoutEffect(scrollToEnd, [messages, scrollToEnd]);

  // Also while something opens or closes by animation, between two messages.
  const followHeight = useCallback(
    (/** @type {HTMLDivElement} */ node) => {
      const observer = new ResizeObserver(scrollToEnd);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [scrollToEnd],
  );

  useEffect(() => {
    pinnedRef.current = true;
  }, [conversationId]);

  const handleSend = (text) => {
    pinnedRef.current = true;
    send(text, files.takeForMessage(), models.current?.id);
  };

  const title = conversations.find((c) => c._id === conversationId)?.title;
  const isEmpty = !conversationId && messages.length === 0;
  const firstName = user?.name?.split(" ")[0] ?? "there";

  useEffect(() => {
    document.title = title ? `${title} · talkin` : "talkin";
  }, [title]);

  return (
    <div className="flex h-full overflow-hidden bg-paper">
      <Sidebar
        conversations={conversations}
        status={status}
        expanded={sidebarExpanded}
        onToggle={toggleSidebar}
        onNewChat={startNewChat}
        onNavigate={() => setMobileOpen(false)}
        onRename={rename}
        onDelete={handleDelete}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center gap-2 px-3 md:px-5">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Open sidebar"
            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-bubble hover:text-ink md:hidden"
          >
            <MenuIcon />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium text-ink/90">{title ?? ""}</h1>
          {!isEmpty && (
            <button
              type="button"
              onClick={startNewChat}
              aria-label="New chat"
              title="New chat"
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-bubble hover:text-ink md:hidden"
            >
              <PlusIcon className="size-4" />
            </button>
          )}
        </header>

        {isEmpty ? (
          /* ---------- New chat: greeting + centred composer ---------- */
          <div className="scroll-thin flex flex-1 flex-col items-center overflow-y-auto px-4 pb-16">
            <div className="my-auto w-full max-w-2xl pt-8">
              <div className="mb-8 flex items-center justify-center gap-3 sm:gap-4">
                <LogoMark className="size-9 rounded-xl sm:size-11" />
                <h2 className="font-serif text-3xl tracking-tight text-ink sm:text-[2.6rem]">
                  {greeting()}, {firstName}
                </h2>
              </div>

              <Composer ref={composerRef} onSend={handleSend} onStop={stop} isStreaming={isStreaming} files={files} models={models} autoFocus />

              <ul className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <li key={s.label}>
                    <button
                      type="button"
                      onClick={() => composerRef.current?.setText(s.prompt)}
                      className="rounded-lg border border-line bg-paper px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-ink"
                    >
                      {s.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          /* ---------- Conversation ---------- */
          <>
            <div ref={scrollRef} onScroll={onScroll} className="scroll-thin flex-1 overflow-y-auto">
              <div ref={followHeight} className="mx-auto w-full max-w-3xl space-y-8 px-4 pt-4 pb-10 sm:px-6">
                {loadStatus === "loading" && (
                  <div className="grid place-items-center py-20 text-muted" role="status">
                    <Spinner className="size-6" />
                    <span className="sr-only">Loading messages</span>
                  </div>
                )}

                {loadStatus === "error" && (
                  <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
                    Couldn't load this conversation. It may have been deleted.
                  </p>
                )}

                {messages.map((m, i) => (
                  <MessageItem key={m.id} message={m} isLast={i === messages.length - 1} />
                ))}
              </div>
            </div>

            <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4 sm:px-6">
              <Composer
                ref={composerRef}
                onSend={handleSend}
                onStop={stop}
                isStreaming={isStreaming}
                files={files}
                models={models}
                placeholder="Reply to talkin…"
                autoFocus
              />
              <p className="mt-2 text-center text-xs text-muted">
                talkin can make mistakes. Please double-check responses.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
