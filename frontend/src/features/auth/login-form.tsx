"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { AuthLayout } from "@/features/auth/auth-layout";
import { isNotConfirmed, useLogin } from "@/features/auth/hooks";
import { bootstrapSession } from "@/lib/api/client";
import { useAppStore } from "@/store/appStore";

export function LoginForm({ returnTo }: { returnTo?: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [twoStep, setTwoStep] = useState(false);
  const [error, setError] = useState("");
  const [notConfirmed, setNotConfirmed] = useState(false);
  const setSession = useAppStore((s) => s.setSession);
  const login = useLogin();
  const safeReturnTo = useMemo(() => {
    const fromQuery = returnTo ?? (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("return_to") : null);
    const fromStorage = typeof window !== "undefined" ? window.sessionStorage.getItem("ai_coo_return_to") : null;
    const candidate = fromQuery || fromStorage;
    return candidate && candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : null;
  }, [returnTo]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotConfirmed(false);
    try {
      await login.mutateAsync({
        email,
        password,
        mfa_code: mfaCode || undefined,
        mfa_recovery_code: recoveryCode || undefined,
      });
      const me = await bootstrapSession();
      setSession(me.user, me.orgs);
      const runtimeReturnTo =
        typeof window !== "undefined"
          ? (() => {
              const query = new URLSearchParams(window.location.search).get("return_to");
              const stored = window.sessionStorage.getItem("ai_coo_return_to");
              const candidate = query || stored;
              return candidate && candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : null;
            })()
          : null;
      if ((runtimeReturnTo || safeReturnTo) && typeof window !== "undefined") {
        window.sessionStorage.removeItem("ai_coo_return_to");
      }
      router.replace(runtimeReturnTo || safeReturnTo || (me.orgs.length ? "/app/dashboard" : "/app/orgs"));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Signing in did not work. Please try again.";
      if (/mfa/i.test(message)) setTwoStep(true);
      setNotConfirmed(isNotConfirmed(err));
      setError(message);
    }
  }

  return (
    <AuthLayout title="Sign in" description="Welcome back.">
      <form className="space-y-4" onSubmit={onSubmit}>
        <Labeled label="Email">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Labeled>
        <Labeled label="Password">
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Labeled>
        {twoStep ? (
          <div className="grid grid-cols-2 gap-3">
            <Labeled label="Code from your app">
              <Input
                autoComplete="one-time-code"
                inputMode="numeric"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </Labeled>
            <Labeled label="Or a backup code">
              <Input value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())} />
            </Labeled>
          </div>
        ) : (
          <button type="button" className="text-sm text-primary underline-offset-4 hover:underline" onClick={() => setTwoStep(true)}>
            I use two-step sign-in
          </button>
        )}
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
            {notConfirmed ? (
              <>
                {". "}
                <Link className="underline underline-offset-4" href={`/auth/confirm?email=${encodeURIComponent(email)}`}>
                  Enter your code
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        <Button className="w-full" disabled={login.isPending} type="submit">
          {login.isPending ? "Signing in..." : "Sign in"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          New here?{" "}
          <Link className="text-primary underline underline-offset-4" href="/auth/register">
            Create an account
          </Link>
          {" or "}
          <Link className="text-primary underline underline-offset-4" href="/demo">
            try the demo
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
