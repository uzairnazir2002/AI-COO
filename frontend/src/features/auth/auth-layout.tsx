import Link from "next/link";
import { Bell, MessageCircleQuestion, Wallet } from "lucide-react";

const points = [
  { icon: Wallet, title: "See your cash", text: "What you have today and how long it lasts." },
  { icon: Bell, title: "Know what needs you", text: "A cost that jumps, a budget that runs over, stock that runs out." },
  { icon: MessageCircleQuestion, title: "Just ask", text: "Ask in your own words. Every answer shows the numbers behind it." },
];

/** The frame of the sign-in pages: the form, and beside it on large screens what the app does. */
export function AuthLayout({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <Link href="/" className="inline-flex items-center gap-2.5 rounded-lg font-semibold">
            <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">AI</span>
            AI COO
          </Link>
          <h1 className="mt-8 text-3xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
      <aside className="hidden items-center border-l border-border bg-card px-12 lg:flex xl:px-20">
        <div className="max-w-md">
          <h2 className="text-4xl font-semibold leading-tight text-balance">Know how your business is doing, every morning.</h2>
          <ul className="mt-10 space-y-6">
            {points.map((point) => (
              <li key={point.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <point.icon aria-hidden className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-medium">{point.title}</p>
                  <p className="mt-0.5 text-sm leading-6 text-muted-foreground">{point.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
