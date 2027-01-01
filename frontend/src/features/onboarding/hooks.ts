"use client";

import { useMemo } from "react";

import { useAlerts } from "@/features/alerts/hooks";
import { useForecast } from "@/features/forecast/hooks";
import { useReports } from "@/features/reports/hooks";
import { useTransactions } from "@/features/transactions/hooks";
import { useAppStore } from "@/store/appStore";

export type OnboardingStep = {
  key: "transactions" | "signal" | "reports";
  title: string;
  description: string;
  href: string;
  cta: string;
  done: boolean;
};

type OnboardingProgressOptions = {
  includeAlerts?: boolean;
};

export function useOnboardingProgress(options: OnboardingProgressOptions = {}) {
  const includeAlerts = options.includeAlerts ?? false;
  const selectedOrg = useAppStore((s) => s.orgs.find((org) => org.org_id === s.selectedOrgId));
  const orgId = selectedOrg?.org_id;

  const transactions = useTransactions({ page: 1, page_size: 1 });
  const reports = useReports();
  const forecast = useForecast(3);
  const alerts = useAlerts("open", undefined, includeAlerts);

  const hasTransactions = (transactions.data?.total ?? 0) > 0;
  const hasReports = (reports.data?.items.length ?? 0) > 0;
  const hasForecast = (forecast.data?.scenarios.base.length ?? 0) > 0;
  const hasAlerts = includeAlerts ? (alerts.data?.items.length ?? 0) > 0 : false;

  const steps: OnboardingStep[] = useMemo(
    () => [
      {
        key: "transactions",
        title: "Add your income and expenses",
        description: "Type them in or import a file from your bank. Every figure in the app is worked out from them.",
        href: "/app/transactions?action=import",
        cta: hasTransactions ? "See transactions" : "Import a file",
        done: hasTransactions,
      },
      {
        key: "signal",
        title: "Look at your forecast",
        description: "See how your cash may change over the next months. It needs at least one full month of data.",
        href: "/app/forecast",
        cta: "Open forecast",
        done: hasForecast || hasAlerts,
      },
      {
        key: "reports",
        title: "Make your first weekly report",
        description: "One page about the week that you can keep or send to a partner.",
        href: "/app/reports?action=generate",
        cta: hasReports ? "See reports" : "Make a report",
        done: hasReports,
      },
    ],
    [hasAlerts, hasForecast, hasReports, hasTransactions],
  );

  const completedCount = steps.filter((step) => step.done).length;
  const isComplete = completedCount === steps.length;
  const nextStep = steps.find((step) => !step.done) ?? null;

  return {
    orgId,
    orgName: selectedOrg?.name ?? null,
    /** False while the answers are still coming, so finished steps are not shown as open. */
    loaded: !transactions.isLoading && !reports.isLoading && !forecast.isLoading,
    steps,
    completedCount,
    isComplete,
    nextStep,
  };
}
