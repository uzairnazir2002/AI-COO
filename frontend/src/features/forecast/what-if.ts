import type { ForecastPoint } from "@/features/forecast/types";

export type WhatIf = { monthlyCost: string; oneTimeCost: string; incomePercent: string; costPercent: string };

export const noChange: WhatIf = { monthlyCost: "", oneTimeCost: "", incomePercent: "", costPercent: "" };

function number(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Cash at the end of each month with the changes applied. A one-time cost is paid in the first month. */
export function cashWithChanges(points: ForecastPoint[], cashToday: number, change: WhatIf): number[] {
  let cash = cashToday - number(change.oneTimeCost);
  return points.map((point) => {
    const income = point.revenue * (1 + number(change.incomePercent) / 100);
    const costs = point.expense * (1 + number(change.costPercent) / 100) + number(change.monthlyCost);
    cash += income - costs;
    return cash;
  });
}
