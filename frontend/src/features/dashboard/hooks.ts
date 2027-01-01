"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api/client";
import { apiPaths } from "@/lib/api/endpoints";
import {
  aiSummarySchema,
  budgetVarianceSchema,
  locationBenchmarkSchema,
  runwaySchema,
  summarySchema,
  workforceDashboardIntelSchema,
} from "@/lib/api/schemas";
import type {
  AiSummaryResponse,
  BudgetVarianceResponse,
  LocationBenchmarkResponse,
  RunwayResponse,
  SummaryResponse,
  WorkforceDashboardIntelResponse,
} from "@/lib/api/schemas";
import { qk } from "@/lib/query/keys";
import { useAppStore } from "@/store/appStore";
import { previousRange } from "@/lib/utils/date-range";
import { daysBetween } from "@/lib/utils/format";
import type { Alert, Cashflow } from "@/types/domain";

/** Short ranges by day, up to four months by week, longer ones by month, so the chart never gets crowded. */
export function chartStep(from: string, to: string): "day" | "week" | "month" {
  const days = daysBetween(from, to);
  return days <= 14 ? "day" : days <= 124 ? "week" : "month";
}

export function useDashboardData() {
  const orgId = useAppStore((s) => s.selectedOrgId);
  const selectedLocationId = useAppStore((s) => s.selectedLocationId);
  const range = useAppStore((s) => s.globalDateRange);
  const from = range.from;
  const to = range.to;

  const enabled = Boolean(orgId);
  const budgetPeriodMonth = `${to.slice(0, 7)}-01`;
  const locationQuery = selectedLocationId ? `&location_id=${selectedLocationId}` : "";

  const summary = useQuery({
    queryKey: qk.summary(orgId || "", from, to, selectedLocationId || ""),
    queryFn: () =>
      api<SummaryResponse>(apiPaths.summary + `?org_id=${orgId}&from=${from}&to=${to}${locationQuery}`, {
        schema: summarySchema,
      }),
    enabled,
  });

  const before = previousRange(range);
  const previous = useQuery({
    queryKey: qk.summary(orgId || "", before.from, before.to, selectedLocationId || ""),
    queryFn: () =>
      api<SummaryResponse>(
        apiPaths.summary + `?org_id=${orgId}&from=${before.from}&to=${before.to}${locationQuery}`,
        { schema: summarySchema },
      ),
    enabled,
  });

  const step = chartStep(from, to);

  const cashflow = useQuery({
    queryKey: qk.cashflow(orgId || "", from, to, step, selectedLocationId || ""),
    queryFn: () =>
      api<Cashflow>(
        apiPaths.cashflow + `?org_id=${orgId}&from=${from}&to=${to}&granularity=${step}${locationQuery}`,
      ),
    enabled,
  });

  const runway = useQuery({
    queryKey: qk.runway(orgId || "", selectedLocationId || ""),
    queryFn: () =>
      api<RunwayResponse>(apiPaths.runway + `?org_id=${orgId}${locationQuery}`, { schema: runwaySchema }),
    enabled,
  });

  const alerts = useQuery({
    queryKey: qk.alerts(orgId || "", "open", "", selectedLocationId || ""),
    queryFn: () => api<{ items: Alert[] }>(apiPaths.alerts + `?org_id=${orgId}&status=open${locationQuery}`),
    enabled,
  });

  const ai = useQuery({
    queryKey: ["ai", orgId, from, to],
    queryFn: () =>
      api<AiSummaryResponse>(apiPaths.aiSummary, {
        method: "POST",
        body: JSON.stringify({ org_id: orgId, from, to }),
        schema: aiSummarySchema,
      }),
    enabled,
  });

  const budgetVariance = useQuery({
    queryKey: qk.budgetVariance(orgId || "", budgetPeriodMonth, "EXPENSE", selectedLocationId || ""),
    queryFn: () =>
      api<BudgetVarianceResponse>(
        `${apiPaths.budgetVariance}?org_id=${orgId}&period=${budgetPeriodMonth}&budget_type=EXPENSE${locationQuery}`,
        { schema: budgetVarianceSchema },
      ),
    enabled,
  });

  const locationBenchmark = useQuery({
    queryKey: qk.locationBenchmark(orgId || "", from, to),
    queryFn: () =>
      api<LocationBenchmarkResponse>(`${apiPaths.locationBenchmark}?org_id=${orgId}&from=${from}&to=${to}`, {
        schema: locationBenchmarkSchema,
      }),
    enabled,
  });

  const workforceDashboard = useQuery({
    queryKey: qk.workforceIntelligenceDashboard(orgId || "", to),
    queryFn: () =>
      api<WorkforceDashboardIntelResponse>(
        `${apiPaths.workforceIntelligenceDashboard}?as_of=${encodeURIComponent(to)}`,
        { schema: workforceDashboardIntelSchema },
      ),
    enabled,
  });

  // The page is useful without the written summary, the comparison or the team figures, so only these can stop it.
  const needed = [summary, cashflow, runway, alerts];

  return {
    orgId,
    from,
    to,
    step,
    before,
    summary: summary.data,
    previous: previous.data,
    cashflow: cashflow.data,
    runway: runway.data,
    alerts: alerts.data?.items ?? [],
    brief: ai.data,
    briefLoading: ai.isLoading,
    budgets: budgetVariance.data,
    locations: locationBenchmark.data?.locations ?? [],
    team: workforceDashboard.data,
    loading: needed.some((query) => query.isLoading),
    error: needed.find((query) => query.error)?.error,
  };
}
