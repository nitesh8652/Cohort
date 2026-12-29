import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useTheme } from "../../../../app/theme.jsx";
import { BookmarkIcon, ChevronDownIcon, LogoutIcon, MoonIcon, SunIcon } from "../../../../shared/ui/Icons.jsx";
import { useAuth } from "../../../auth/hooks/useAuth.js";

function Avatar({ name }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-paper"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/**
 * Account button at the foot of the sidebar; opens a menu with the memory
 * page, the theme switch and sign-out.
 * @param {{ collapsed?: boolean }} props `collapsed` shows only the avatar.
 */
export function UserMenu({ collapsed = false }) {
  const { user, logout, isLoggingOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(/** @type {HTMLDivElement | null} */ (null));

  useEffect(() => {
    if (!open) return;
    const onPointer = (e) => {
      if (!rootRef.current?.contains(/** @type {Node} */ (e.target))) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  const itemClass =
    "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-bubble disabled:opacity-60";

  return (
    <div ref={rootRef} className="relative">
      {open && (
        <div
          role="menu"
          className={`absolute bottom-full z-30 mb-2 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-lg ${
            collapsed ? "left-0" : "inset-x-0 w-auto"
          }`}
        >
          <p className="truncate px-3 pt-1.5 pb-2 text-xs text-muted">{collapsed ? user.email : "Settings"}</p>
          <Link to="/settings/memory" role="menuitem" className={itemClass}>
            <BookmarkIcon className="size-4" />
            Memory
          </Link>
          <button type="button" role="menuitem" onClick={toggleTheme} className={itemClass}>
            {theme === "dark" ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
            {theme === "dark" ? "Light theme" : "Dark theme"}
          </button>
          <button type="button" role="menuitem" onClick={logout} disabled={isLoggingOut} className={itemClass}>
            <LogoutIcon className="size-4" />
            {isLoggingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className={`flex w-full items-center gap-3 rounded-xl text-left transition-colors hover:bg-bubble ${
          collapsed ? "justify-center p-1" : "px-2 py-2"
        }`}
      >
        <Avatar name={user.name} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs text-muted">{user.email}</span>
            </span>
            <ChevronDownIcon className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
          </>
        )}
      </button>
    </div>
  );
}
