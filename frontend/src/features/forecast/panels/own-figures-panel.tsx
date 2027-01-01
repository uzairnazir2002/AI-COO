"use client";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ForecastPoint } from "@/features/forecast/types";
import { formatMoney, formatMonth } from "@/lib/utils/format";

export type DraftRow = { revenue: string; expense: string };

/** The figure in use. When the owner replaced it, the calculated one stays visible below. */
function Figure({ label, shown, calculated, own }: { label: string; shown: number; calculated: string; own: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium tabular-nums">{formatMoney(shown)}</p>
      {own !== null ? <p className="text-xs text-muted-foreground">Yours. Calculated: {formatMoney(calculated)}</p> : null}
    </div>
  );
}

export function OwnFiguresPanel({
  points,
  drafts,
  editable,
  pending,
  onChange,
  onDiscard,
  onSave,
  onUseCalculated,
}: {
  points: ForecastPoint[];
  drafts: Record<string, DraftRow>;
  editable: boolean;
  pending: boolean;
  onChange: (month: string, row: DraftRow) => void;
  onDiscard: (month: string) => void;
  onSave: (month: string) => Promise<void>;
  onUseCalculated: (month: string) => Promise<void>;
}) {
  return (
    <Panel>
      <PanelHeader>
        <h2 className="text-base font-semibold">Use your own figures</h2>
        <p className="text-sm text-muted-foreground">Do you know something the past months do not show, such as a new contract? Type it here. Leave a box empty to keep the calculated figure.</p>
      </PanelHeader>
      <PanelBody className="divide-y divide-border p-0">
        {points.map((point) => {
          const draft = drafts[point.month] ?? { revenue: "", expense: "" };
          const changed = Boolean(draft.revenue || draft.expense);
          const own = point.revenue_override !== null || point.expense_override !== null;
          return (
            <div key={point.month} className="grid grid-cols-2 items-end gap-3 px-5 py-4 text-sm lg:grid-cols-[7rem_1fr_1fr_1fr_1fr_12rem] lg:items-center">
              <p className="col-span-2 font-semibold lg:col-span-1">{formatMonth(point.month)}</p>
              <Figure label="Money in" shown={point.revenue} calculated={point.revenue_calculated} own={point.revenue_override} />
              <Figure label="Money out" shown={point.expense} calculated={point.expense_calculated} own={point.expense_override} />
              <Input
                data-testid={`forecast-override-revenue-${point.month}`}
                aria-label={`Your money in for ${formatMonth(point.month)}`}
                placeholder="Your money in"
                inputMode="decimal"
                disabled={!editable}
                value={draft.revenue}
                onChange={(event) => onChange(point.month, { ...draft, revenue: event.target.value })}
              />
              <Input
                data-testid={`forecast-override-expense-${point.month}`}
                aria-label={`Your money out for ${formatMonth(point.month)}`}
                placeholder="Your money out"
                inputMode="decimal"
                disabled={!editable}
                value={draft.expense}
                onChange={(event) => onChange(point.month, { ...draft, expense: event.target.value })}
              />
              <div className="col-span-2 flex gap-2 lg:col-span-1">
                {changed ? (
                  <>
                    <Button data-testid={`forecast-save-${point.month}`} size="sm" disabled={pending} onClick={() => void onSave(point.month)}>
                      Save
                    </Button>
                    <Button data-testid={`forecast-reset-${point.month}`} size="sm" variant="ghost" onClick={() => onDiscard(point.month)}>
                      Cancel
                    </Button>
                  </>
                ) : editable && own ? (
                  <Button data-testid={`forecast-use-calculated-${point.month}`} size="sm" variant="outline" disabled={pending} onClick={() => void onUseCalculated(point.month)}>
                    Use calculated
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
      </PanelBody>
    </Panel>
  );
}
