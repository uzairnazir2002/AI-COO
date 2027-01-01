"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { AuthLayout } from "@/features/auth/auth-layout";
import { useAcceptInvite, useRegister } from "@/features/auth/hooks";

export function RegisterForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const register = useRegister();
  const acceptInvite = useAcceptInvite();
  const inviteMode = inviteToken.length > 0;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setInviteToken(params.get("invite_token") || "");
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (inviteMode) {
        await acceptInvite.mutateAsync({ token: inviteToken, password });
        router.replace("/auth/login");
        return;
      }
      await register.mutateAsync({ email, password });
      router.replace(`/auth/confirm?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : inviteMode ? "The invitation could not be accepted" : "The account could not be created");
    }
  }

  return (
    <AuthLayout
      title={inviteMode ? "Join your team" : "Create your account"}
      description={inviteMode ? "Choose a password to accept the invitation." : "We send a code to your email to check that it is yours."}
    >
      <form className="space-y-4" onSubmit={onSubmit}>
        {!inviteMode ? (
          <Labeled label="Email">
            <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Labeled>
        ) : null}
        <Labeled label="Password">
          <Input
            placeholder="At least 8 characters"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
        </Labeled>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button className="w-full" disabled={register.isPending || acceptInvite.isPending} type="submit">
          {inviteMode ? "Accept invitation" : "Create account"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link className="text-primary underline-offset-4 hover:underline" href="/auth/login">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
