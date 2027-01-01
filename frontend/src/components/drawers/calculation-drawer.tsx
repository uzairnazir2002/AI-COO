"use client";

import { DetailDrawer } from "@/components/drawers/detail-drawer";
import type { Explanation } from "@/lib/api/schemas";
import { formatMoney } from "@/lib/utils/format";

/** The rule and the amounts behind a number, as sent by the server that calculated it. */
export function CalculationDetails({ explanation }: { explanation: Explanation }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border/70 bg-card p-3">
        <p className="text-xs text-muted-foreground">How it is calculated</p>
        <p className="mt-2 text-sm font-medium leading-relaxed">{explanation.formula}</p>
      </div>
      {explanation.inputs.length > 0 ? (
        <dl className="space-y-2">
          {explanation.inputs.map((input) => (
            <div
              key={input.label}
              className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3 py-2 text-sm"
            >
              <dt className="text-muted-foreground">{input.label}</dt>
              <dd className="text-right font-medium">
                {input.kind === "money" ? formatMoney(input.value) : input.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

export function CalculationDrawer({
  open,
  onClose,
  metricLabel,
  explanation,
}: {
  open: boolean;
  onClose: () => void;
  metricLabel: string;
  explanation: Explanation;
}) {
  return (
    <DetailDrawer open={open} onClose={onClose} title={metricLabel}>
      <CalculationDetails explanation={explanation} />
    </DetailDrawer>
  );
}
