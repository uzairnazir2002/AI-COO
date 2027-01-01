"use client";

import { useCallback } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { ProgressiveDisclosure } from "@/components/common/progressive-disclosure";
import { CalculationDrawer } from "@/components/drawers/calculation-drawer";
import { PageHeader } from "@/components/layout/page-header";
import { OnboardingProgressRail } from "@/components/shell/onboarding-progress-rail";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDashboardData } from "@/features/dashboard/hooks";
import { AskPanel } from "@/features/dashboard/panels/ask-panel";
import { AttentionPanel } from "@/features/dashboard/panels/attention-panel";
import { BriefPanel } from "@/features/dashboard/panels/brief-panel";
import { BudgetsPanel } from "@/features/dashboard/panels/budgets-panel";
import { CashPanel } from "@/features/dashboard/panels/cash-panel";
import { LocationsPanel } from "@/features/dashboard/panels/locations-panel";
import { MoneyPanel } from "@/features/dashboard/panels/money-panel";
import { TeamPanel } from "@/features/dashboard/panels/team-panel";
import { useOnboardingProgress } from "@/features/onboarding/hooks";
import { canEdit } from "@/lib/auth/rbac";
import { toNumber } from "@/lib/utils/chart";
import { formatLongDate, todayISO } from "@/lib/utils/format";
import { useAppStore } from "@/store/appStore";

const metricLabels: Record<string, string> = {
  cash_balance: "Cash today",
  runway: "How long cash lasts",
  burn_rate_monthly: "Average loss per month",
  revenue: "Money in",
  expenses: "Money out",
  net_profit: "Profit",
  net_margin_pct: "Profit as a share of money in",
};

export function DashboardPageClient() {
  const data = useDashboardData();
  const onboarding = useOnboardingProgress();
  const isDemo = useAppStore((s) => Boolean(s.user?.demo_expires_at));
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const experienceTier = useAppStore((s) => s.experienceTier);
  const role = useAppStore((s) => s.orgs.find((org) => org.org_id === s.selectedOrgId)?.role);
  const metric = searchParams.get("metric");

  const explain = useCallback(
    (next: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next) params.set("metric", next);
      else params.delete("metric");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  if (!data.orgId) {
    return (
      <EmptyState
        title="Add your business to start"
        description="Once your business is here, this page shows your cash, what needs your attention and how the month is going."
        actions={[{ label: "Add a business", href: "/app/orgs" }]}
      />
    );
  }

  if (data.error) {
    return (
      <ErrorState
        description={String((data.error as Error).message || data.error)}
        onRetry={() => {
          void queryClient.invalidateQueries({
            predicate: (q) => Array.isArray(q.queryKey) && q.queryKey.length > 1 && q.queryKey[1] === data.orgId,
          });
        }}
      />
    );
  }

  // Zeros shown while the figures load would look like real figures.
  if (data.loading) return <TodaySkeleton />;

  const points = (data.cashflow?.points ?? []).map((point) => ({
    date: point.date,
    revenue: toNumber(point.revenue),
    expense: toNumber(point.expense),
  }));
  const explanation = metric === "runway" ? data.runway?.explain : metric ? data.summary?.explain[metric] : undefined;

  const more = (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <BudgetsPanel budgets={data.budgets} />
      <TeamPanel team={data.team} />
      {data.locations.some((row) => row.location_id) ? <LocationsPanel rows={data.locations} /> : null}
    </div>
  );

  return (
    <div className="space-y-4 md:space-y-5">
      <PageHeader
        title="Today"
        description={formatLongDate(todayISO())}
        actions={
          canEdit(role) ? (
            <Button asChild variant="outline">
              <Link href="/app/transactions?action=compose">Add money in or out</Link>
            </Button>
          ) : null
        }
      />

      {onboarding.orgId && onboarding.loaded && !onboarding.isComplete && !isDemo ? (
        <OnboardingProgressRail
          completedCount={onboarding.completedCount}
          totalSteps={onboarding.steps.length}
          nextStep={onboarding.nextStep}
        />
      ) : null}

      <CashPanel summary={data.summary} runway={data.runway} onExplain={explain} />

      <div className="grid items-start gap-4 md:gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4 md:space-y-5">
          <AttentionPanel alerts={data.alerts} />
          {points.length > 0 ? (
            <MoneyPanel
              range={{ from: data.from, to: data.to }}
              before={data.before}
              step={data.step}
              points={points}
              summary={data.summary}
              previous={data.previous}
              onExplain={explain}
            />
          ) : (
            <EmptyState
              title="No money in or out in these dates"
              description="Choose other dates at the top of the page, or add your income and expenses."
              actions={[
                { label: "Import a file", href: "/app/transactions?action=import" },
                { label: "Open money", href: "/app/transactions", variant: "outline" },
              ]}
            />
          )}
        </div>
        <div className="space-y-4 md:space-y-5">
          <AskPanel />
          <BriefPanel brief={data.brief} loading={data.briefLoading} />
        </div>
      </div>

      {experienceTier === "simple" ? (
        <ProgressiveDisclosure title="Show budgets and team" hideLabel="Hide budgets and team">
          {more}
        </ProgressiveDisclosure>
      ) : (
        more
      )}

      {explanation && metric ? (
        <CalculationDrawer
          open
          onClose={() => explain(null)}
          metricLabel={metricLabels[metric] ?? "Number"}
          explanation={explanation}
        />
      ) : null}
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-36 w-full" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  );
}
