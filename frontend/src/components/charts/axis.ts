import { formatCompactMoney } from "@/lib/utils/format";

const tick = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };

/** The quiet grid and axes every chart shares. */
export const gridProps = { vertical: false, stroke: "hsl(var(--border))" } as const;
export const xAxisProps = { tickLine: false, axisLine: { stroke: "hsl(var(--border))" }, tick, minTickGap: 12 } as const;
export const moneyAxisProps = {
  tickFormatter: (value: number) => formatCompactMoney(value),
  tickLine: false,
  axisLine: false,
  width: 56,
  tick,
} as const;
