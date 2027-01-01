"use client";

import { ChevronRight } from "lucide-react";

import { Panel } from "@/components/layout/panel";
import type { RunwayResponse, SummaryResponse } from "@/lib/api/schemas";
import { formatMoney } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

/** "96 days" is hard to picture, so longer times are also given in months. */
export function cashLasts(runway: RunwayResponse | undefined): { value: string; note: string } {
  switch (runway?.status) {
    case "BURNING": {
      const days = runway.runway_days ?? 0;
      const months = Math.round(days / 30);
      return {
        value: `${days} ${days === 1 ? "day" : "days"}`,
        note: `${months >= 2 ? `About ${months} months. ` : ""}You spend ${formatMoney(runway.monthly_burn)} more than you earn each month.`,
      };
    }
    case "OUT_OF_CASH":
      return { value: "No cash left", note: "Your cash is at zero or below." };
    case "NOT_BURNING":
      return { value: "Not running out", note: "In your last full months you earned at least as much as you spent." };
    case "WHOLE_BUSINESS_ONLY":
      return { value: "All locations only", note: "Cash belongs to the whole business. Choose all locations to see this." };
    case "NOT_ENOUGH_DATA":
      return { value: "Not known yet", note: "This needs one full month of income and expenses." };
    default:
      return { value: "—", note: "Loading" };
  }
}

function BigNumber({
  label,
  value,
  note,
  warning,
  onClick,
}: {
  label: string;
  value: string;
  note: string;
  warning?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="group flex w-full flex-col space-y-1 p-5 text-left hover:bg-muted/50 md:p-6">
      <span className="flex w-full items-center justify-between text-sm text-muted-foreground">
        {label}
        <span className="flex items-center text-xs text-primary">
          How?
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </span>
      <span className={cn("block text-3xl font-semibold tabular-nums md:text-4xl", warning && "text-danger")}>{value}</span>
      <span className="block text-sm text-muted-foreground">{note}</span>
    </button>
  );
}

export function CashPanel({
  summary,
  runway,
  onExplain,
}: {
  summary?: SummaryResponse;
  runway?: RunwayResponse;
  onExplain: (metric: string) => void;
}) {
  const lasts = cashLasts(runway);
  return (
    <Panel className="grid divide-y divide-border overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
      <BigNumber
        label="Cash today"
        value={formatMoney(summary?.cash_balance)}
        note="Starting cash plus all money in, minus all money out."
        warning={Number(summary?.cash_balance ?? 0) < 0}
        onClick={() => onExplain("cash_balance")}
      />
      <BigNumber
        label="How long cash lasts"
        value={lasts.value}
        note={lasts.note}
        warning={Boolean(runway?.alert)}
        onClick={() => onExplain("runway")}
      />
    </Panel>
  );
}
