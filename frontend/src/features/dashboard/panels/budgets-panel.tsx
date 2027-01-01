"use client";

import Link from "next/link";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import type { BudgetVarianceResponse } from "@/lib/api/schemas";
import { cn } from "@/lib/utils/cn";
import { toNumber } from "@/lib/utils/chart";
import { formatMoney, formatMonth } from "@/lib/utils/format";

/** The budgets of one month, the most used first. */
export function BudgetsPanel({ budgets }: { budgets?: BudgetVarianceResponse }) {
  const lines = (budgets?.lines ?? [])
    .map((line) => ({ name: line.category, planned: toNumber(line.planned_amount), spent: toNumber(line.actual_amount) }))
    .filter((line) => line.planned > 0)
    .sort((a, b) => b.spent / b.planned - a.spent / a.planned);

  return (
    <Panel data-testid="budget-overview">
      <PanelHeader className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Budgets{budgets ? `, ${formatMonth(budgets.period_month.slice(0, 7))}` : ""}</h2>
        <Link href="/app/budgets" className="text-sm text-primary hover:underline">
          Open budgets
        </Link>
      </PanelHeader>
      <PanelBody className="space-y-4">
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">No budgets for this month. Set one to get a warning before you overspend.</p>
        ) : null}
        {lines.slice(0, 5).map((line) => {
          const over = line.spent - line.planned;
          return (
            <div key={line.name} className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <span className="truncate font-medium">{line.name}</span>
                <span className={cn("shrink-0", over > 0 ? "font-medium text-danger" : "text-muted-foreground")}>
                  {over > 0 ? `${formatMoney(over)} over` : `${formatMoney(-over)} left`}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full", over > 0 ? "bg-danger" : "bg-primary")}
                  style={{ width: `${Math.min(100, (line.spent / line.planned) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {formatMoney(line.spent)} spent of {formatMoney(line.planned)}
              </p>
            </div>
          );
        })}
      </PanelBody>
    </Panel>
  );
}
