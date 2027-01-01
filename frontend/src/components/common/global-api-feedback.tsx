"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { useToast } from "@/components/common/use-toast";
import { Button } from "@/components/ui/button";
import { API_CLIENT_EVENT_NAME, type ApiClientEventDetail } from "@/lib/api/events";
import { clearTokens, rememberDemo, wasDemo } from "@/lib/auth/tokens";
import { useAppStore } from "@/store/appStore";

function sanitizeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/app/dashboard";
  return value;
}

export function GlobalApiFeedback() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const clearSession = useAppStore((s) => s.clearSession);
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [returnTo, setReturnTo] = useState("/app/dashboard");
  const lastNetworkToastAt = useRef(0);

  const [demoEnded, setDemoEnded] = useState(false);
  const isPublicRoute = useMemo(() => ["/", "/demo"].includes(pathname) || pathname.startsWith("/auth/"), [pathname]);

  useEffect(() => {
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<ApiClientEventDetail>).detail;
      if (!detail) return;

      if (detail.kind === "network_error") {
        const now = Date.now();
        if (now - lastNetworkToastAt.current > 5000) {
          lastNetworkToastAt.current = now;
          toast.toast({
            title: "No connection to the app",
            description: "Check your internet. We will keep trying.",
            variant: "warning",
          });
        }
        return;
      }

      if (detail.kind === "auth_expired") {
        if (isPublicRoute) return;
        const demo = wasDemo();
        setDemoEnded(demo);
        const current = typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : pathname;
        setReturnTo(sanitizeReturnTo(current));
        clearTokens();
        clearSession();
        queryClient.clear();
        if (!demo) {
          toast.toast({
            title: "You were signed out",
            description: "Please sign in again.",
            variant: "warning",
          });
        }
        setOpen(true);
      }
    };

    window.addEventListener(API_CLIENT_EVENT_NAME, onEvent as EventListener);
    return () => window.removeEventListener(API_CLIENT_EVENT_NAME, onEvent as EventListener);
  }, [clearSession, isPublicRoute, pathname, queryClient, toast]);

  if (!open) return null;

  if (demoEnded) {
    return (
      <div className="fixed inset-0 z-[130] flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-2xl">
          <h2 className="text-xl font-semibold">This demo has ended</h2>
          <p className="mt-2 text-sm text-muted-foreground">Its made-up business was deleted. You can start again with a fresh one.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { rememberDemo(false); setOpen(false); router.replace("/"); }}>
              Home page
            </Button>
            <Button onClick={() => { setOpen(false); router.replace("/demo"); }}>Start a new demo</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-background p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-2xl">
        <h2 className="text-xl font-semibold">You were signed out</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          It was a while ago that you signed in. Sign in again and you come back to this page.
        </p>
        <div className="mt-5 flex justify-end">
          <Button
            onClick={() => {
              const target = sanitizeReturnTo(returnTo);
              setOpen(false);
              if (typeof window !== "undefined") {
                window.sessionStorage.setItem("ai_coo_return_to", target);
              }
              router.replace(`/auth/login?return_to=${encodeURIComponent(target)}`);
            }}
          >
            Sign in
          </Button>
          <Button variant="outline" className="ml-2" onClick={() => setOpen(false)}>
            Not now
          </Button>
        </div>
      </div>
    </div>
  );
}
