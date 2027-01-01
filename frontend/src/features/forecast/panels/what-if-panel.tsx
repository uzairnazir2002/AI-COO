"use client";

import { useState } from "react";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import type { ForecastPoint } from "@/features/forecast/types";
import { cashWithChanges, noChange, type WhatIf } from "@/features/forecast/what-if";
import { formatMoney, formatMonth } from "@/lib/utils/format";

const fields: Array<{ key: keyof WhatIf; label: string; placeholder: string }> = [
  { key: "monthlyCost", label: "New cost every month, such as a new employee", placeholder: "0" },
  { key: "oneTimeCost", label: "One big purchase next month", placeholder: "0" },
  { key: "incomePercent", label: "Income goes up by % (use minus for down)", placeholder: "0" },
  { key: "costPercent", label: "All costs go up by % (use minus for down)", placeholder: "0" },
];

export function WhatIfPanel({ points, cashToday }: { points: ForecastPoint[]; cashToday: number }) {
  const [change, setChange] = useState<WhatIf>(noChange);
  const last = points[points.length - 1];
  if (!last) return null;

  const cash = cashWithChanges(points, cashToday, change);
  const end = cash[cash.length - 1];
  const emptyIndex = cash.findIndex((amount) => amount < 0);
  const difference = Math.round(end - last.cash);

  return (
    <Panel data-testid="forecast-what-if">
      <PanelHeader>
        <h2 className="text-base font-semibold">Try a decision before you make it</h2>
        <p className="text-sm text-muted-foreground">Nothing here is saved.</p>
      </PanelHeader>
      <PanelBody className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          {fields.map(({ key, label, placeholder }) => (
            <Labeled key={key} label={label}>
              <Input placeholder={placeholder} inputMode="decimal" value={change[key]} onChange={(event) => setChange({ ...change, [key]: event.target.value })} />
            </Labeled>
          ))}
        </div>
        <div className="space-y-4 rounded-2xl bg-muted/50 p-5" aria-live="polite">
          <div>
            <p className="text-sm text-muted-foreground">Cash at the end of {formatMonth(last.month)}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums" data-testid="what-if-cash">{formatMoney(Math.round(end))}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {difference === 0
                ? "The same as the forecast."
                : `${formatMoney(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than the forecast of ${formatMoney(Math.round(last.cash))}.`}
            </p>
          </div>
          <p className={emptyIndex >= 0 ? "text-sm font-medium text-danger" : "text-sm"}>
            {emptyIndex >= 0 ? `Your cash would run out in ${formatMonth(points[emptyIndex].month)}.` : "Your cash would not run out in this time."}
          </p>
        </div>
      </PanelBody>
    </Panel>
  );
}
