"use client";

import { Fragment } from "react";

import { AppShell } from "@/components/shell/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { useSessionBootstrap } from "@/lib/auth/session";
import { useAppStore } from "@/store/appStore";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { loading } = useSessionBootstrap(true);
  const org = useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId));

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl pt-20 space-y-4 px-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // A new currency or time zone redraws the page, so no amount keeps the old one.
  return (
    <AppShell>
      <Fragment key={`${org?.currency}|${org?.timezone}`}>{children}</Fragment>
    </AppShell>
  );
}
