"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { SectionHeader } from "@/components/common/section-header";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BudgetDialog, type BudgetToEdit } from "@/features/budgets/panels/budget-dialog";
import { BudgetList } from "@/features/budgets/panels/budget-list";
import { useBudgetVariance, useBudgets } from "@/features/budgets/hooks";
import { canEdit } from "@/lib/auth/rbac";
import { formatMoney, formatMonth, todayISO } from "@/lib/utils/format";
import { toNumber } from "@/lib/utils/chart";
import { useAppStore } from "@/store/appStore";

export default function BudgetsPage() {
  const selectedOrg = useAppStore((s) => s.orgs.find((org) => org.org_id === s.selectedOrgId));
  const editable = canEdit(selectedOrg?.role);
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  // null: closed, "new": an empty form, otherwise the budget being changed.
  const [form, setForm] = useState<BudgetToEdit | "new" | null>(null);

  const period = `${month}-01`;
  const budgets = useBudgets(period, "ALL", false);
  const variance = useBudgetVariance(period, "ALL");

  if (!selectedOrg) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then you can set a budget for each kind of cost."
        actions={[{ label: "Add a business", href: "/app/orgs" }]}
      />
    );
  }

  const rows = (budgets.data ?? []).map((budget) => {
    const line = variance.data?.lines.find((item) => item.category === budget.category && item.budget_type === budget.budget_type);
    return { budget, planned: toNumber(budget.planned_amount), actual: toNumber(line?.actual_amount) };
  });
  const costs = rows.filter((row) => row.budget.budget_type === "EXPENSE").sort((a, b) => b.actual / (b.planned || 1) - a.actual / (a.planned || 1));
  const income = rows.filter((row) => row.budget.budget_type === "REVENUE").sort((a, b) => a.budget.category.localeCompare(b.budget.category));
  const planned = costs.reduce((sum, row) => sum + row.planned, 0);
  const spent = costs.reduce((sum, row) => sum + row.actual, 0);
  const left = planned - spent;
  const error = (budgets.error ?? variance.error) as Error | null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Budgets"
        description="What you plan to spend each month, and what you have spent so far."
        actions={
          <>
            <Input
              aria-label="Budget month"
              type="month"
              value={month}
              onChange={(event) => event.target.value && setMonth(event.target.value)}
              className="w-44"
            />
            {editable ? (
              <Button onClick={() => setForm("new")}>
                <Plus className="mr-2 h-4 w-4" />
                Add a budget
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <ErrorState
          title="The budgets could not be loaded"
          description={error.message}
          onRetry={() => {
            void budgets.refetch();
            void variance.refetch();
          }}
        />
      ) : budgets.isLoading || variance.isLoading ? (
        <SkeletonPanel rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={`No budgets for ${formatMonth(month)}`}
          description="Set a budget for a cost, such as fuel, and you get an alert before you overspend."
          actions={editable ? [{ label: "Add a budget", onClick: () => setForm("new") }] : []}
        />
      ) : (
        <>
          {costs.length > 0 ? (
            <Panel>
              <PanelHeader className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                <div>
                  <h2 className="text-base font-semibold">Costs in {formatMonth(month)}</h2>
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(spent)} spent of {formatMoney(planned)} planned
                  </p>
                </div>
                <p className={left < 0 ? "text-xl font-semibold text-danger" : "text-xl font-semibold"}>
                  {formatMoney(Math.abs(left))} {left < 0 ? "over" : "left"}
                </p>
              </PanelHeader>
              <PanelBody className="p-0">
                <BudgetList rows={costs} editable={editable} onEdit={setForm} />
              </PanelBody>
            </Panel>
          ) : null}
          {income.length > 0 ? (
            <Panel>
              <PanelHeader>
                <h2 className="text-base font-semibold">Income goals for {formatMonth(month)}</h2>
              </PanelHeader>
              <PanelBody className="p-0">
                <BudgetList rows={income} editable={editable} onEdit={setForm} />
              </PanelBody>
            </Panel>
          ) : null}
        </>
      )}

      {form ? <BudgetDialog key={form === "new" ? "new" : form.id} month={month} budget={form === "new" ? null : form} onClose={() => setForm(null)} /> : null}
    </div>
  );
}
