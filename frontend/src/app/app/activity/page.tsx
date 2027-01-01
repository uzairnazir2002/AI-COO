"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { SectionHeader } from "@/components/common/section-header";
import { Panel, PanelHeader } from "@/components/layout/panel";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { Button } from "@/components/ui/button";
import { useJobs, useRuntimeSlos, useSystemStatus } from "@/features/activity/hooks";
import { plainWords } from "@/lib/ux/labels";
import { useAppStore } from "@/store/appStore";

const working = ["PENDING", "RUNNING", "RETRYING"];

/** For whoever runs the system: is everything working, and what did it do last? */
export default function SystemPage() {
  const orgId = useAppStore((s) => s.selectedOrgId);
  const jobs = useJobs({ page: 1, page_size: 5 });
  const runtime = useRuntimeSlos();
  const systemStatus = useSystemStatus();

  if (!orgId) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then you can see here whether everything is working."
        actions={[{ label: "Add a business", href: "/app/orgs" }]}
      />
    );
  }

  const recentJobs = jobs.data?.items ?? [];
  const slowPages = (runtime.data?.endpoints ?? []).filter((endpoint) => endpoint.breach).length;
  const facts = [
    { label: "Jobs running now", value: recentJobs.filter((job) => working.includes(job.status)).length, tab: "jobs" },
    { label: "Slow or failing requests", value: slowPages, tab: "runtime" },
    { label: "Planned jobs", value: (systemStatus.data?.scheduler ?? []).length, tab: "runtime" },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="System"
        description="Is everything working? For whoever looks after the app."
        actions={
          <Button asChild variant="outline">
            <Link href="/app/admin-console">Open the admin console</Link>
          </Button>
        }
      />

      {jobs.error ? <ErrorState title="The jobs could not be loaded" onRetry={() => void jobs.refetch()} /> : null}
      {jobs.isLoading || runtime.isLoading || systemStatus.isLoading ? (
        <SkeletonPanel rows={4} />
      ) : (
        <>
          <Panel className="overflow-hidden">
            <ul className="divide-y divide-border">
              {facts.map((fact) => (
                <li key={fact.label}>
                  <Link href={`/app/admin-console?tab=${fact.tab}`} className="flex items-center gap-4 px-5 py-4 hover:bg-muted/40">
                    <span className="flex-1">{fact.label}</span>
                    <span className="font-semibold tabular-nums">{fact.value}</span>
                    <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel>
            <PanelHeader>
              <h2 className="text-base font-semibold">Last jobs</h2>
            </PanelHeader>
            {recentJobs.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">Nothing yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentJobs.map((job) => (
                  <li key={job.task_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                    <span className="min-w-0 break-words">{job.task_name}</span>
                    <span className="text-muted-foreground">{plainWords(job.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
