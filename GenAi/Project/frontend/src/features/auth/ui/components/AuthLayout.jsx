import { Logo } from "../../../../shared/ui/Logo.jsx";

const MODELS = ["Gemini", "ChatGPT", "Claude", "and more"];

/**
 * Split layout for sign-in and sign-up: a solid brand panel on wide screens,
 * and a roomy, centred form column.
 * @param {{ title: string, subtitle: string, children: import("react").ReactNode, footer?: import("react").ReactNode }} props
 */
export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="hidden flex-col justify-between bg-accent p-16 text-white lg:flex">
        <Logo inverted />

        <div className="max-w-md space-y-8">
          <h2 className="text-5xl leading-[1.05] font-semibold tracking-tight">
            Every model.
            <br />
            One quiet place.
          </h2>
          <p className="text-lg leading-relaxed text-accent-soft">
            Talk to the AI models you already use, side by side, without the clutter.
          </p>
          <ul className="flex flex-wrap gap-3">
            {MODELS.map((model) => (
              <li key={model} className="rounded-full bg-accent-strong px-4 py-2 text-sm font-medium">
                {model}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-sm text-accent-soft">© {new Date().getFullYear()} downbot</p>
      </aside>

      <main className="flex flex-col px-6 py-10 sm:px-12 lg:px-20">
        <div className="lg:hidden">
          <Logo />
        </div>

        <div className="flex flex-1 items-center justify-center py-16">
          <div className="w-full max-w-sm">
            <header className="space-y-3">
              <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
              <p className="text-[15px] leading-relaxed text-muted">{subtitle}</p>
            </header>

            <div className="mt-12">{children}</div>

            {footer && <div className="mt-10 text-center text-sm text-muted">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}
