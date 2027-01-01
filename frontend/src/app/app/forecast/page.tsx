"use client";

import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { SectionHeader } from "@/components/common/section-header";
import { useToast } from "@/components/common/use-toast";
import { CalculationDetails } from "@/components/drawers/calculation-drawer";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { TabNav } from "@/components/layout/tab-nav";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useClearForecastOverride, useForecast, useForecastOverride } from "@/features/forecast/hooks";
import { OutlookPanel } from "@/features/forecast/panels/outlook-panel";
import { OwnFiguresPanel, type DraftRow } from "@/features/forecast/panels/own-figures-panel";
import { WhatIfPanel } from "@/features/forecast/panels/what-if-panel";
import type { ForecastPoint } from "@/features/forecast/types";
import { canEdit } from "@/lib/auth/rbac";
import { toNumber } from "@/lib/utils/chart";
import { formatMonth } from "@/lib/utils/format";
import { isTierAtLeast } from "@/lib/ux/experience";
import { useAppStore } from "@/store/appStore";

type Scenario = "base" | "high" | "low";

function badAmount(value: string) {
  const amount = Number(value);
  return value !== "" && (!Number.isFinite(amount) || amount < 0);
}

export default function ForecastPage() {
  const [months, setMonths] = useState<3 | 6 | 12>(6);
  const [scenario, setScenario] = useState<Scenario>("base");
  const [tab, setTab] = useState("outlook");
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});

  const toast = useToast();
  const showWhatIf = isTierAtLeast(useAppStore((s) => s.experienceTier), "standard");
  const role = useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId)?.role);
  const forecast = useForecast(months);
  const override = useForecastOverride();
  const clearOverride = useClearForecastOverride();
  const apiScenario = scenario.toUpperCase() as "BASE" | "HIGH" | "LOW";

  // Figures being typed belong to one scenario, and a shorter time can hide their month.
  useEffect(() => {
    setDrafts({});
  }, [months, scenario]);

  const cashToday = toNumber(forecast.data?.cash_today);
  const points = useMemo<ForecastPoint[]>(() => {
    let cash = cashToday;
    return (forecast.data?.scenarios[scenario] ?? []).map((item) => {
      const revenue = toNumber(item.revenue_pred);
      const expense = toNumber(item.expense_pred);
      cash += revenue - expense;
      return { ...item, revenue, expense, cash, range: [toNumber(item.confidence_low), toNumber(item.confidence_high)] };
    });
  }, [cashToday, forecast.data, scenario]);
  const hasFigures = points.some((point) => point.revenue > 0 || point.expense > 0);

  function discard(month: string) {
    setDrafts(({ [month]: _removed, ...rest }) => rest);
  }

  async function save(month: string) {
    const revenue = drafts[month]?.revenue.trim() ?? "";
    const expense = drafts[month]?.expense.trim() ?? "";
    if (badAmount(revenue) || badAmount(expense)) {
      toast.toast({ title: "Enter a number, zero or more", variant: "danger" });
      return;
    }
    try {
      await override.mutateAsync({
        month,
        scenario: apiScenario,
        revenue_override: revenue ? Number(revenue) : undefined,
        expense_override: expense ? Number(expense) : undefined,
      });
      discard(month);
      toast.toast({ title: `Your figures for ${formatMonth(month)} are saved` });
    } catch (error) {
      toast.toast({ title: "Your figures could not be saved", description: error instanceof Error ? error.message : undefined, variant: "danger" });
    }
  }

  async function backToCalculated(month: string) {
    try {
      await clearOverride.mutateAsync({ month, scenario: apiScenario });
      toast.toast({ title: `${formatMonth(month)} uses the calculated figures again` });
    } catch (error) {
      toast.toast({ title: "Your figures could not be removed", description: error instanceof Error ? error.message : undefined, variant: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Forecast"
        description="What the coming months may look like, based on your last full months."
        actions={
          <>
            <Select value={String(months)} onValueChange={(value) => setMonths(Number(value) as 3 | 6 | 12)}>
              <SelectTrigger aria-label="How far ahead" className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="3">3 months</SelectItem>
                <SelectItem value="6">6 months</SelectItem>
                <SelectItem value="12">12 months</SelectItem>
              </SelectContent>
            </Select>
            <Select value={scenario} onValueChange={(value) => setScenario(value as Scenario)}>
              <SelectTrigger aria-label="How business goes" className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="base">As usual</SelectItem>
                <SelectItem value="high">Better than usual</SelectItem>
                <SelectItem value="low">Worse than usual</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
      />

      <TabNav
        active={tab}
        onChange={setTab}
        items={[
          { id: "outlook", label: "Outlook" },
          ...(showWhatIf ? [{ id: "what-if", label: "What if" }] : []),
          { id: "own", label: "Your figures" },
        ]}
      />

      {forecast.error ? (
        <ErrorState title="The forecast could not be loaded" description={(forecast.error as Error).message} onRetry={() => void forecast.refetch()} />
      ) : forecast.isLoading ? (
        <SkeletonPanel rows={6} />
      ) : (
        <>
          {forecast.data && !forecast.data.enough_data ? (
            <EmptyState
              title="The forecast needs one full month of income and costs"
              description="Until then it shows zero. You can also enter your own figures."
              actions={[{ label: "Open Money", href: "/app/transactions" }]}
            />
          ) : forecast.data && !hasFigures ? (
            <EmptyState
              title="No income or costs in your last full months"
              description="The forecast is an average of those months, so it shows zero. Add newer transactions, or enter your own figures."
              actions={[{ label: "Open Money", href: "/app/transactions" }]}
            />
          ) : null}
          {tab === "outlook" && hasFigures ? <OutlookPanel points={points} cashToday={cashToday} /> : null}
          {tab === "outlook" && forecast.data?.explain ? (
            <Panel data-testid="forecast-explanation">
              <PanelHeader><h2 className="text-base font-semibold">Where these figures come from</h2></PanelHeader>
              <PanelBody><CalculationDetails explanation={forecast.data.explain} /></PanelBody>
            </Panel>
          ) : null}
          {tab === "what-if" && showWhatIf ? <WhatIfPanel points={points} cashToday={cashToday} /> : null}
          {tab === "own" ? (
            <OwnFiguresPanel
              points={points}
              drafts={drafts}
              editable={canEdit(role)}
              pending={override.isPending || clearOverride.isPending}
              onChange={(month, row) => setDrafts((current) => ({ ...current, [month]: row }))}
              onDiscard={discard}
              onSave={save}
              onUseCalculated={backToCalculated}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
