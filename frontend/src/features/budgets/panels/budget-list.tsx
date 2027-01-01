import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { formatMoney } from "@/lib/utils/format";
import type { Budget } from "@/types/domain";

export type BudgetRow = { budget: Budget; planned: number; actual: number };

/** How a budget stands, in words. For income, more than planned is good. */
function standing({ budget, planned, actual }: BudgetRow) {
  const difference = planned - actual;
  if (budget.budget_type === "REVENUE") {
    return difference > 0 ? { text: `${formatMoney(difference)} to go`, bad: false } : { text: "Goal reached", bad: false };
  }
  return difference < 0 ? { text: `${formatMoney(-difference)} over`, bad: true } : { text: `${formatMoney(difference)} left`, bad: false };
}

export function BudgetList({ rows, editable, onEdit }: { rows: BudgetRow[]; editable: boolean; onEdit: (budget: Budget) => void }) {
  return (
    <ul className="divide-y divide-border">
      {rows.map((row) => {
        const { text, bad } = standing(row);
        const used = row.planned > 0 ? Math.min(100, (row.actual / row.planned) * 100) : row.actual > 0 ? 100 : 0;
        return (
          <li key={row.budget.id} data-testid="budget-row" className="flex items-center gap-4 px-5 py-4 text-sm">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex justify-between gap-3">
                <span className="truncate font-medium">{row.budget.category}</span>
                <span className={cn("shrink-0", bad ? "font-medium text-danger" : "text-muted-foreground")}>{text}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", bad ? "bg-danger" : "bg-primary")} style={{ width: `${used}%` }} />
              </div>
              <p className="text-muted-foreground">
                {formatMoney(row.actual)} {row.budget.budget_type === "REVENUE" ? "earned" : "spent"} of {formatMoney(row.planned)}
                {row.budget.notes ? `. ${row.budget.notes}` : ""}
              </p>
            </div>
            {editable ? (
              <Button size="sm" variant="ghost" aria-label={`Change the ${row.budget.category} budget`} onClick={() => onEdit(row.budget)}>
                <Pencil className="h-4 w-4" />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
