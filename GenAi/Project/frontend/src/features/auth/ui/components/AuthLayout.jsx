import { Logo } from "../../../../shared/ui/Logo.jsx";
import { ThemeToggle } from "../../../../shared/ui/ThemeToggle.jsx";

const MODELS = ["Gemini", "ChatGPT", "Claude", "and more"];

/** Stacked chat cards with two feature chips: the brand panel's illustration. */
function BrandIllustration() {
  return (
    <div aria-hidden="true" className="relative h-64 w-full max-w-md">
      {/* back card */}
      <div className="absolute left-0 top-10 h-44 w-80 rounded-xl border border-white/25 bg-white/15 p-7">
        <div className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-white/70" />
          <span className="h-2.5 w-16 rounded-full bg-white/40" />
        </div>
        <div className="absolute inset-x-7 bottom-7 space-y-2">
          <span className="block h-2.5 w-3/4 rounded-full bg-white/30" />
          <span className="block h-2.5 w-2/3 rounded-full bg-white/30" />
        </div>
      </div>

      {/* front card */}
      <div className="absolute left-24 top-0 w-80 rounded-xl bg-white p-6 shadow-[0_18px_40px_-20px_rgba(40,0,80,0.55)]">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-medium text-[#1b1c1a]">
            <svg viewBox="0 0 24 24" className="size-5 text-brand-panel" fill="currentColor">
              <path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6L10 3zm8 10l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9L18 13z" />
            </svg>
            Multi-model
          </span>
          <span className="size-2.5 rounded-full bg-brand-panel" />
        </div>
        <div className="mt-10 space-y-2.5">
          <span className="block h-2.5 w-full rounded-full bg-[#e9e8e4]" />
          <span className="block h-2.5 w-2/3 rounded-full bg-[#e9e8e4]" />
        </div>
      </div>

      {/* feature chips */}
      <span className="absolute left-6 top-[13.5rem] inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1.5 text-xs font-medium text-[#6800b4]">
        <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a7 7 0 0 0-4 12.7V19h8v-3.3A7 7 0 0 0 12 3z" />
          <path d="M10 22h4" />
        </svg>
        Context
      </span>
      <span className="absolute left-64 top-[13.4rem] inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-brand-panel-strong px-3.5 py-1.5 text-xs font-medium text-white">
        <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
        Side by side
      </span>
    </div>
  );
}

/**
 * Split layout for sign-in and sign-up (design generated with Google Stitch):
 * a solid violet brand panel on wide screens and a calm, centred form column.
 * @param {{ title: string, subtitle: string, children: import("react").ReactNode, footer?: import("react").ReactNode }} props
 */
export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-brand-panel px-16 py-14 text-white lg:flex xl:px-20">
        {/* Wrapped so the column's default stretch doesn't widen the image. */}
        <div className="self-start">
          <Logo inverted />
        </div>

        <div className="max-w-xl space-y-10">
          <BrandIllustration />
          <div className="space-y-6">
            <h2 className="text-5xl leading-[1.1] font-semibold tracking-tight xl:text-6xl">Every model. One quiet place.</h2>
            <p className="max-w-lg text-lg leading-relaxed text-white/85">
              Talk to the AI models you already use, side by side, without the clutter.
            </p>
          </div>
          <ul className="flex flex-wrap gap-3">
            {MODELS.map((model) => (
              <li key={model} className="rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-sm font-medium text-white/90">
                {model}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-sm text-white/75">© {new Date().getFullYear()} TalkIn. All rights reserved.</p>
      </aside>

      <main className="flex flex-col px-6 py-10 sm:px-12 lg:px-20">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Logo />
          </div>
          <ThemeToggle className="ml-auto" />
        </div>

        <div className="flex flex-1 items-center justify-center py-16">
          <div className="w-full max-w-md">
            <header className="space-y-3">
              <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
              <p className="text-base leading-relaxed text-muted">{subtitle}</p>
            </header>

            <div className="mt-10">{children}</div>

            {footer && <div className="mt-10 text-center text-[15px] text-muted">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}
