"use client";

import Link from "next/link";

import { useAppStore } from "@/store/appStore";

/** Above every page of the demo, so that nobody takes the made-up numbers for real or types in their own. */
export function DemoNotice() {
  const expiresAt = useAppStore((s) => s.user?.demo_expires_at);
  if (!expiresAt) return null;
  const until = new Date(expiresAt).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });
  return (
    <div className="border-b border-border bg-primary/10">
      <p className="mx-auto max-w-[1400px] px-4 py-2 text-sm md:px-6">
        <strong className="font-medium">Demo with made-up numbers.</strong> Change anything you like: only you see it, and it is
        deleted on {until}.{" "}
        <Link href="/auth/register" className="whitespace-nowrap font-medium text-foreground underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}
