"use client";

import Link from "next/link";
import { Check } from "lucide-react";

import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { useOnboardingProgress } from "@/features/onboarding/hooks";
import { cn } from "@/lib/utils/cn";

export default function OnboardingPage() {
  const progress = useOnboardingProgress({ includeAlerts: true });

  if (!progress.orgId) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then we will show you the three steps to get going."
        actions={[{ label: "Add a business", href: "/app/orgs" }]}
      />
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader
        title="Get started"
        description={`Three steps to set up ${progress.orgName || "your business"}. ${progress.completedCount} of ${progress.steps.length} done.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/app/dashboard">Go to Today</Link>
          </Button>
        }
      />
      <Panel>
        <ol className="divide-y divide-border">
          {progress.steps.map((step, index) => (
            <li key={step.key} className="flex flex-wrap items-start gap-4 p-5">
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                  step.done ? "bg-success/15 text-success" : "bg-primary/10 text-primary",
                )}
              >
                {step.done ? <Check className="h-4 w-4" aria-label="Done" /> : index + 1}
              </span>
              <div className="min-w-56 flex-1">
                <h2 className="font-semibold">{step.title}</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </div>
              <Button asChild variant={step.key === progress.nextStep?.key ? "default" : "outline"}>
                <Link href={step.href}>{step.cta}</Link>
              </Button>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
