import { useState } from "react";
import { NavLink } from "react-router";
import { ChatIcon, PencilIcon, PlusIcon, SidebarIcon, TrashIcon } from "../../../../shared/ui/Icons.jsx";
import { Logo } from "../../../../shared/ui/Logo.jsx";
import { DeleteChatDialog } from "./DeleteChatDialog.jsx";
import { RenameChatDialog } from "./RenameChatDialog.jsx";
import { UserMenu } from "./UserMenu.jsx";

const iconButton =
  "grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-bubble hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** Rename and delete buttons on a chat row. */
const chatAction =
  "grid size-7 place-items-center rounded-md text-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/**
 * @param {Object} props
 * @param {import("../../api/chat.api.js").Conversation[]} props.conversations
 * @param {"idle" | "loading" | "ready" | "error"} props.status
 * @param {boolean} props.expanded      Full width (desktop) or open (mobile).
 * @param {() => void} props.onToggle
 * @param {() => void} props.onNewChat
 * @param {() => void} props.onNavigate Called after picking a chat (closes the mobile drawer).
 * @param {(conversationId: string, title: string) => Promise<void>} props.onRename Rejects when renaming fails.
 * @param {(conversationId: string) => Promise<void>} props.onDelete Rejects when deleting fails.
 */
export function Sidebar({ conversations, status, expanded, onToggle, onNewChat, onNavigate, onRename, onDelete }) {
  const [toRename, setToRename] = useState(
    /** @type {import("../../api/chat.api.js").Conversation | null} */ (null),
  );
  const [toDelete, setToDelete] = useState(
    /** @type {import("../../api/chat.api.js").Conversation | null} */ (null),
  );

  return (
    <>
      {/* Mobile backdrop */}
      <div
        aria-hidden="true"
        onClick={onToggle}
        className={`fixed inset-0 z-30 bg-black/30 transition-opacity md:hidden ${
          expanded ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        aria-label="Chats"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-line bg-sidebar transition-[transform,width] duration-200 md:static md:z-auto md:translate-x-0 ${
          expanded ? "translate-x-0 md:w-72" : "-translate-x-full md:w-14"
        }`}
      >
        {/* Collapsed rail (desktop only) */}
        <div className={`hidden h-full flex-col items-center gap-2 py-3 ${expanded ? "" : "md:flex"}`}>
          <button type="button" onClick={onToggle} aria-label="Open sidebar" title="Open sidebar" className={iconButton}>
            <SidebarIcon />
          </button>
          <button
            type="button"
            onClick={onNewChat}
            aria-label="New chat"
            title="New chat"
            className="grid size-9 place-items-center rounded-full bg-accent text-accent-button-text transition-colors hover:bg-accent-strong"
          >
            <PlusIcon className="size-4" />
          </button>
          <div className="mt-auto">
            <UserMenu collapsed />
          </div>
        </div>

        {/* Full panel */}
        <div className={`flex h-full min-w-72 flex-col ${expanded ? "" : "md:hidden"}`}>
          <div className="flex h-14 items-center justify-between px-3">
            <span className="origin-left scale-90">
              <Logo />
            </span>
            <button type="button" onClick={onToggle} aria-label="Close sidebar" title="Close sidebar" className={iconButton}>
              <SidebarIcon />
            </button>
          </div>

          <div className="px-3 pt-1 pb-3">
            <button
              type="button"
              onClick={onNewChat}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-sm font-medium text-accent transition-colors hover:bg-bubble"
            >
              <span className="grid size-7 place-items-center rounded-full bg-accent text-accent-button-text">
                <PlusIcon className="size-4" />
              </span>
              New chat
            </button>
          </div>

          <nav className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            <h2 className="px-2 pb-2 text-xs font-medium text-muted">Recents</h2>

            {status === "loading" && (
              <ul className="space-y-2 px-2" aria-label="Loading chats">
                {[70, 55, 80, 45].map((w) => (
                  <li key={w} className="h-4 animate-pulse rounded bg-line" style={{ width: `${w}%` }} />
                ))}
              </ul>
            )}

            {status === "error" && <p className="px-2 text-sm text-muted">Couldn't load your chats.</p>}

            {status === "ready" && conversations.length === 0 && (
              <p className="px-2 text-sm text-muted">No chats yet. Start one!</p>
            )}

            <ul className="space-y-0.5">
              {conversations.map((c) => (
                <li key={c._id} className="group relative">
                  <NavLink
                    to={`/chat/${c._id}`}
                    onClick={onNavigate}
                    title={c.title}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg py-1.5 pr-16 pl-2 text-sm transition-colors ${
                        isActive ? "bg-bubble font-medium text-ink" : "text-ink/80 hover:bg-bubble/70 hover:text-ink"
                      }`
                    }
                  >
                    <ChatIcon className="size-4 shrink-0 text-muted" />
                    <span className="truncate">{c.title || "New conversation"}</span>
                  </NavLink>
                  {/* Shown on hover or focus; always visible on touch screens. */}
                  <div className="absolute inset-y-0 right-1 flex items-center transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
                    <button
                      type="button"
                      onClick={() => setToRename(c)}
                      aria-label={`Rename chat: ${c.title || "New conversation"}`}
                      title="Rename chat"
                      className={`${chatAction} hover:text-ink`}
                    >
                      <PencilIcon className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToDelete(c)}
                      aria-label={`Delete chat: ${c.title || "New conversation"}`}
                      title="Delete chat"
                      className={`${chatAction} hover:text-danger`}
                    >
                      <TrashIcon className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </nav>

          <div className="border-t border-line p-2">
            <UserMenu />
          </div>
        </div>
      </aside>

      {toRename && (
        <RenameChatDialog conversation={toRename} onRename={onRename} onClose={() => setToRename(null)} />
      )}
      {toDelete && (
        <DeleteChatDialog conversation={toDelete} onDelete={onDelete} onClose={() => setToDelete(null)} />
      )}
    </>
  );
}
