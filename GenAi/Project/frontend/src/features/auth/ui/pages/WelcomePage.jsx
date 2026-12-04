import { Button } from "../../../../shared/ui/Button.jsx";
import { Logo } from "../../../../shared/ui/Logo.jsx";
import { ThemeToggle } from "../../../../shared/ui/ThemeToggle.jsx";
import { useAuth, useCurrentUser } from "../../hooks/useAuth.js";

const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" });

/** `/` — signed-in landing page showing the account from `GET /auth/me`. */
export default function WelcomePage() {
  const user = useCurrentUser();
  const { logout, isLoggingOut } = useAuth();

  if (!user) return null;
  const firstName = user.name.split(" ")[0];

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-20 max-w-5xl items-center justify-between px-6 sm:px-10">
          <Logo />
          <div className="flex items-center gap-4">
            <ThemeToggle />
            <span
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent"
            >
              {firstName.charAt(0).toUpperCase()}
            </span>
            <Button variant="secondary" onClick={logout} isLoading={isLoggingOut} className="h-10 px-4 text-sm">
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-24 sm:px-10">
        <p className="text-sm font-medium text-accent">You're signed in</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">Hello, {firstName}.</h1>
        <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">
          Your talkin account is ready. Conversations with Gemini, ChatGPT and Claude are on the way.
        </p>

        <section className="mt-16 rounded-2xl border border-line bg-surface p-8 sm:p-10">
          <h2 className="text-base font-semibold">Account</h2>
          <dl className="mt-8 grid gap-8 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Name</dt>
              <dd className="mt-1.5 font-medium">{user.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Email</dt>
              <dd className="mt-1.5 font-medium break-all">{user.email}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Member since</dt>
              <dd className="mt-1.5 font-medium">{dateFormat.format(new Date(user.createdAt))}</dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}
