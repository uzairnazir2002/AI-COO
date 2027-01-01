"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { api, bootstrapSession } from "@/lib/api/client";
import { apiPaths } from "@/lib/api/endpoints";
import { tokenSchema, type MeResponse, type TokenResponse } from "@/lib/api/schemas";
import { clearTokens, getAccessToken, rememberDemo, setTokens, wasDemo } from "@/lib/auth/tokens";
import { useAppStore } from "@/store/appStore";

const slowAfterMs = 6000;

/** A visitor who comes back finds the demo as they left it. */
async function demoAlreadyOpen(): Promise<MeResponse | null> {
  if (!getAccessToken() && !wasDemo()) return null;
  const me = await bootstrapSession().catch(() => null);
  return me?.user.demo_expires_at ? me : null;
}

async function newDemo(): Promise<MeResponse> {
  const tokens = await api<TokenResponse>(apiPaths.demo, {
    method: "POST",
    body: JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    skipAuth: true,
    schema: tokenSchema,
  });
  clearTokens();
  if (tokens.access_token && tokens.refresh_token) setTokens(tokens.access_token, tokens.refresh_token);
  rememberDemo(true);
  return bootstrapSession();
}

export function StartDemo() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setSession = useAppStore((s) => s.setSession);
  const clearSession = useAppStore((s) => s.clearSession);
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false);
  const started = useRef(false);

  const start = useCallback(async () => {
    setError("");
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), slowAfterMs);
    try {
      const me = (await demoAlreadyOpen()) ?? (await newDemo());
      queryClient.clear();
      clearSession();
      setSession(me.user, me.orgs);
      router.replace("/app/dashboard");
    } catch (err) {
      const offline = !(err instanceof Error) || /fetch|network/i.test(err.message);
      setError(offline ? "The demo could not be reached. Please try again in a minute." : err.message);
    } finally {
      window.clearTimeout(timer);
    }
  }, [clearSession, queryClient, router, setSession]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  return (
    <main className="flex min-h-dvh items-center justify-center px-5">
      <div className="w-full max-w-md">
        {error ? (
          <div role="alert">
            <h1 className="text-3xl font-semibold">The demo did not open</h1>
            <p className="mt-3 leading-7 text-muted-foreground">{error}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button onClick={() => void start()}>Try again</Button>
              <Button asChild variant="outline">
                <Link href="/">Back to the home page</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div role="status">
            <Loader2 aria-hidden className="h-7 w-7 animate-spin text-primary" />
            <h1 className="mt-5 text-3xl font-semibold">Opening your demo</h1>
            <p className="mt-3 leading-7 text-muted-foreground">
              {slow
                ? "The server was asleep and is waking up. The first visit can take up to a minute."
                : "We are setting up Brightside, a made-up cleaning and repairs company, just for you."}
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
