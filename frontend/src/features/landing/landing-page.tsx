import Link from "next/link";
import { ArrowRight, Bell, Boxes, FileText, PiggyBank, Users, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import askDark from "@/features/landing/images/ask-dark.webp";
import askLight from "@/features/landing/images/ask-light.webp";
import forecastDark from "@/features/landing/images/forecast-dark.webp";
import forecastLight from "@/features/landing/images/forecast-light.webp";
import todayDark from "@/features/landing/images/today-dark.webp";
import todayLight from "@/features/landing/images/today-light.webp";
import whyDark from "@/features/landing/images/why-dark.webp";
import whyLight from "@/features/landing/images/why-light.webp";
import { Screenshot } from "@/features/landing/screenshot";
import { cn } from "@/lib/utils/cn";

const sourceCode = "https://github.com/uzairnazir2002/AI-COO";

const highlights = [
  {
    title: "Ask in your own words",
    text: "Type a question the way you would ask your bookkeeper. The assistant looks it up in your records, answers in a few sentences, and lists exactly what it read.",
    light: askLight,
    dark: askDark,
    alt: "A question about losing money, answered with amounts and a list of the records that were used",
  },
  {
    title: "Every number shows its working",
    text: "Press “How?” next to a figure to see the sum behind it: what went in, which months were used, and when you will be warned.",
    light: whyLight,
    dark: whyDark,
    alt: "The calculation behind how long cash lasts: cash today divided by the average loss per month",
  },
  {
    title: "See trouble months ahead",
    text: "The forecast carries your last full months forward, so you find out in January that July looks tight. Change a price or a cost to see what happens.",
    light: forecastLight,
    dark: forecastDark,
    alt: "A chart of expected cash falling slowly over the next six months",
  },
];

const inside = [
  { icon: Wallet, title: "Money", text: "All income and costs in one list. Import it from a bank file." },
  { icon: PiggyBank, title: "Budgets", text: "What you planned to spend, and what is left this month." },
  { icon: Bell, title: "Alerts", text: "Costs that jump, budgets that run over, stock that runs out." },
  { icon: Boxes, title: "Stock", text: "What you have in each place, and how many days it lasts." },
  { icon: Users, title: "Team", text: "Work times, days off and payroll for everyone." },
  { icon: FileText, title: "Reports", text: "One file a week for your partner or accountant." },
];

const honest = [
  {
    title: "It reads, it does not guess",
    text: "The AI gets figures only through fixed lookups in your records. The app does the sums, not the AI.",
  },
  {
    title: "Its numbers are checked",
    text: "Before you see an answer, every amount in it is compared with the records it came from. Anything that does not match is marked.",
  },
  {
    title: "You make the decisions",
    text: "It can suggest a budget or a next step. Nothing changes until you approve it.",
  },
];

const questions = [
  {
    q: "What happens when I open the demo?",
    a: "You get your own copy of Brightside, a made-up cleaning and repairs company with a year of history. Change, add or delete anything. Nobody else sees it, and it is deleted after a day.",
  },
  {
    q: "Do I have to sign up?",
    a: "No. The demo needs no email and no password. Emails, bank connections and file uploads are switched off in it.",
  },
  {
    q: "Can I run my real business on it?",
    a: "Not yet. AI COO is a portfolio project, built to show how such a product should work. Please use made-up numbers.",
  },
  {
    q: "How is it built?",
    a: "Next.js and TypeScript in front, FastAPI and PostgreSQL behind, with Redis and Celery for background work. The AI model can be swapped, and the app still answers from its own data when no model is available.",
  },
];

function DemoButton({ className }: { className?: string }) {
  return (
    <Button asChild size="lg" className={cn("h-12 px-6 text-base", className)}>
      <Link href="/demo" prefetch={false}>
        Try the live demo
        <ArrowRight aria-hidden className="ml-2 h-4 w-4" />
      </Link>
    </Button>
  );
}

export function LandingPage() {
  return (
    <div className="overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2">
        Skip to content
      </a>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5 font-semibold">
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
            AI
          </span>
          AI COO
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm">
          <a href="#inside" className="hidden rounded-lg px-3 py-2 hover:bg-muted sm:block">What is inside</a>
          <a href="#questions" className="hidden rounded-lg px-3 py-2 hover:bg-muted sm:block">Questions</a>
          <Link href="/auth/login" className="rounded-lg px-3 py-2 font-medium hover:bg-muted">Sign in</Link>
        </nav>
      </header>

      <main id="main">
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-12 md:pb-24 md:pt-20">
          <h1 className="max-w-3xl text-balance text-4xl font-bold leading-[1.08] sm:text-5xl md:text-6xl">
            Know how your business is doing, every morning.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">
            AI COO shows a small service business its cash, how long it will last, and what needs attention today. Then you can just
            ask it why.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <DemoButton />
            <p className="text-sm text-muted-foreground">No sign-up. Opens in a few seconds.</p>
          </div>
          <Screenshot
            light={todayLight}
            dark={todayDark}
            priority
            sizes="(min-width: 1152px) 1112px, 100vw"
            alt="The Today page: cash today, how long cash lasts, four things that need attention and a box to ask a question"
            className="mt-12 max-sm:ml-0 max-sm:w-[175%] max-sm:max-w-none md:mt-16"
          />
        </section>

        <div className="border-y border-border bg-card">
          <div className="mx-auto max-w-6xl space-y-20 px-5 py-20 md:space-y-28 md:py-28">
            {highlights.map((item, index) => (
              <section key={item.title} className="grid items-center gap-8 lg:grid-cols-12 lg:gap-14">
                <div className={cn("lg:col-span-5", index % 2 === 1 && "lg:order-last")}>
                  <h2 className="text-balance text-3xl font-bold md:text-4xl">{item.title}</h2>
                  <p className="mt-4 max-w-prose text-lg leading-8 text-muted-foreground">{item.text}</p>
                </div>
                <div className="lg:col-span-7">
                  <Screenshot light={item.light} dark={item.dark} alt={item.alt} sizes="(min-width: 1024px) 640px, 100vw" />
                </div>
              </section>
            ))}
          </div>
        </div>

        <section id="inside" className="mx-auto max-w-6xl scroll-mt-4 px-5 py-20 md:py-28">
          <h2 className="text-3xl font-bold md:text-4xl">The rest of the business, in the same place</h2>
          <ul className="mt-10 grid gap-x-12 sm:grid-cols-2">
            {inside.map((item) => (
              <li key={item.title} className="flex gap-4 border-t border-border py-6">
                <item.icon aria-hidden className="mt-1 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <h3 className="text-lg font-semibold">{item.title}</h3>
                  <p className="mt-1 leading-7 text-muted-foreground">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-[hsl(222_45%_14%)] text-white">
          <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
            <h2 className="max-w-2xl text-balance text-3xl font-bold md:text-4xl">An assistant you can check</h2>
            <div className="mt-12 grid gap-10 md:grid-cols-3">
              {honest.map((item) => (
                <div key={item.title}>
                  <h3 className="text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 leading-7 text-white/75">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="questions" className="mx-auto grid max-w-6xl scroll-mt-4 gap-10 px-5 py-20 md:py-28 lg:grid-cols-12">
          <h2 className="text-3xl font-bold md:text-4xl lg:col-span-4">Questions</h2>
          <dl className="lg:col-span-8">
            {questions.map((item) => (
              <div key={item.q} className="border-t border-border py-6 first:border-t-0 first:pt-0 lg:first:pt-2">
                <dt className="text-lg font-semibold">{item.q}</dt>
                <dd className="mt-2 max-w-prose leading-7 text-muted-foreground">{item.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="border-t border-border bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 px-5 py-16 md:py-20">
            <div>
              <h2 className="text-balance text-3xl font-bold md:text-4xl">Have a look around Brightside</h2>
              <p className="mt-3 text-lg text-muted-foreground">It is losing a little money every month. See if you can find out why.</p>
            </div>
            <DemoButton />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted-foreground">
          <p>Designed and built by Uzair Nazir.</p>
          <div className="flex gap-5">
            <a href={sourceCode} className="underline-offset-4 hover:text-foreground hover:underline">Source code</a>
            <Link href="/auth/register" className="underline-offset-4 hover:text-foreground hover:underline">Create an account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
