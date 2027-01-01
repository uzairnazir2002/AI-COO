"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { AuthLayout } from "@/features/auth/auth-layout";
import { useConfirmRegistration, useLocalConfirmationCode, useResendConfirmation } from "@/features/auth/hooks";
import { forgetSignUp, pendingPassword } from "@/features/auth/pending-sign-up";

export default function ConfirmPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  /** Token from the emailed link. Only this one is submitted automatically, never text being typed. */
  const [linkToken, setLinkToken] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  /** When registration did not pass `?email=`, user can enter an address to resend. */
  const [emailForResend, setEmailForResend] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const confirm = useConfirmRegistration();
  const resend = useResendConfirmation();
  const local = useLocalConfirmationCode(email ?? "").data;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const fromLink = params.get("token") || "";
    // Without a code in the link, keep what the visitor may already have typed.
    if (fromLink) setToken(fromLink);
    setLinkToken(fromLink);
    setEmail(params.get("email"));
  }, []);

  useEffect(() => {
    if (!linkToken) return;
    let cancelled = false;
    (async () => {
      try {
        await confirm.mutateAsync({ token: linkToken });
        if (!cancelled) router.replace("/auth/login");
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "That did not work. Please try again.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // run once when the link has been read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkToken]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (token) {
        await confirm.mutateAsync({ token });
      } else {
        const resolvedEmail = (email || emailForResend.trim()).trim();
        if (!resolvedEmail || !code.trim()) {
          setError("Enter your email and the 6-digit code.");
          return;
        }
        await confirm.mutateAsync({ email: resolvedEmail, code: code.trim(), new_password: pendingPassword(resolvedEmail) });
        forgetSignUp();
      }
      router.replace("/auth/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Please try again.");
    }
  }

  return (
    <AuthLayout
      title={local?.emailsOff ? "Confirm your email" : "Check your email"}
      description={local?.emailsOff ? "This copy of the app runs on your own computer and sends no emails." : email ? `We sent a 6-digit code to ${email}. Enter it here.` : "Enter your email and the 6-digit code we sent you."}
    >
      <form className="space-y-4" onSubmit={onSubmit}>
        {!email ? (
          <Labeled label="Email">
            <Input type="email" autoComplete="email" value={emailForResend} onChange={(e) => setEmailForResend(e.target.value)} />
          </Labeled>
        ) : null}
        {local?.emailsOff && local.code ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 p-3 text-sm">
            <p>
              Your code is <strong className="tabular-nums">{local.code}</strong>
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => setCode(local.code ?? "")}>
              Use this code
            </Button>
          </div>
        ) : null}
        <Labeled label="6-digit code">
          <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
        </Labeled>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">I have a long code from a link</summary>
          <Input className="mt-2" aria-label="Code from the link" value={token} onChange={(event) => setToken(event.target.value)} />
        </details>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button className="w-full" disabled={confirm.isPending} type="submit">
          {confirm.isPending ? "Checking..." : "Confirm"}
        </Button>
        {email || emailForResend.trim() ? (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={resend.isPending || cooldown > 0}
            onClick={() => {
              resend.mutate({ email: email || emailForResend.trim() });
              setCooldown(30);
            }}
          >
            {cooldown > 0 ? `You can ask again in ${cooldown} seconds` : "Send a new code"}
          </Button>
        ) : null}
        <p className="text-center text-sm text-muted-foreground">
          Already confirmed?{" "}
          <Link className="text-primary underline-offset-4 hover:underline" href="/auth/login">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
