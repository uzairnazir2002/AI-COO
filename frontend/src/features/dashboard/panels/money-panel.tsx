"use client";

import dynamic from "next/dynamic";

import { ChartFrame } from "@/components/charts/chart-frame";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { pointLabel, type MoneyPoint, type Step } from "@/features/dashboard/money-points";
import type { SummaryResponse } from "@/lib/api/schemas";
import { toNumber } from "@/lib/utils/chart";
import { formatRange, type DateRange } from "@/lib/utils/date-range";
import { formatMoney } from "@/lib/utils/format";

// The chart library is large, so the numbers come first and the chart follows in the space kept for it.
const MoneyChart = dynamic(() => import("@/features/dashboard/panels/money-chart").then((file) => file.MoneyChart), { ssr: false });

/** "12% more than before", or nothing when there is no earlier amount to compare with. */
function change(now: number, before: number) {
  if (before <= 0) return null;
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return "Same as before";
  return `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} than before`;
}

function profitWords(amount: number) {
  return `${amount < 0 ? "loss" : "profit"} of ${formatMoney(Math.abs(amount))}`;
}

function Amount({ label, value, note, mark, onClick }: { label: string; value: string; note: string | null; mark?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-baseline justify-between gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-muted/60 sm:block sm:p-3">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        {mark ? <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: mark }} /> : null}
        {label}
      </span>
      <span className="text-right sm:text-left">
        <span className="block text-lg font-semibold tabular-nums sm:mt-1 xl:text-2xl">{value}</span>
        {note ? <span className="block text-xs text-muted-foreground sm:mt-0.5">{note}</span> : null}
      </span>
    </button>
  );
}

export function MoneyPanel({
  range,
  before,
  step,
  points,
  summary,
  previous,
  onExplain,
}: {
  range: DateRange;
  before: DateRange;
  step: Step;
  points: MoneyPoint[];
  summary?: SummaryResponse;
  previous?: SummaryResponse;
  onExplain: (metric: string) => void;
}) {
  const revenue = toNumber(summary?.revenue);
  const expenses = toNumber(summary?.expenses);
  const profit = toNumber(summary?.net_profit);
  const moneyIn = change(revenue, toNumber(previous?.revenue));
  const moneyOut = change(expenses, toNumber(previous?.expenses));
  const compared = previous && (toNumber(previous.revenue) > 0 || toNumber(previous.expenses) > 0);

  return (
    <Panel>
      <PanelHeader>
        <h2 className="text-base font-semibold">Money in and out</h2>
        <p className="text-sm text-muted-foreground">{formatRange(range.from, range.to)}</p>
      </PanelHeader>
      <PanelBody className="space-y-4">
        <div className="-mx-2 grid gap-1 sm:-mx-3 sm:grid-cols-3">
          <Amount label="Money in" value={formatMoney(revenue)} note={moneyIn} mark="var(--money-in)" onClick={() => onExplain("revenue")} />
          <Amount label="Money out" value={formatMoney(expenses)} note={moneyOut} mark="var(--money-out)" onClick={() => onExplain("expenses")} />
          <Amount
            label={profit < 0 ? "Loss" : "Profit"}
            value={formatMoney(Math.abs(profit))}
            note={previous && compared ? `Before: ${profitWords(toNumber(previous.net_profit))}` : null}
            onClick={() => onExplain("net_profit")}
          />
        </div>

        <ChartFrame
          className="h-60 w-full md:h-72"
          label="Money in and out chart"
          description={`Money in and money out for each ${step}, ${formatRange(range.from, range.to)}. The same amounts are in the table below.`}
        >
          <MoneyChart points={points} step={step} />
        </ChartFrame>

        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
          <table className="mt-2 w-full text-right tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">{step === "week" ? "Week of" : step === "month" ? "Month" : "Day"}</th>
                <th className="py-1 font-medium">Money in</th>
                <th className="py-1 font-medium">Money out</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.date} className="border-t border-border">
                  <td className="py-1.5 text-left">{pointLabel(point.date, step)}</td>
                  <td>{formatMoney(point.revenue)}</td>
                  <td>{formatMoney(point.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        {compared ? (
          <p className="text-xs text-muted-foreground">“Before” is {formatRange(before.from, before.to)}.</p>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
