"use client";

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";

import { ChartCanvas } from "@/components/charts/chart-canvas";
import { FinancialTooltip } from "@/components/charts/chart-tooltip";
import { pointLabel, type MoneyPoint, type Step } from "@/features/dashboard/money-points";
import { formatCompactMoney } from "@/lib/utils/format";

export function MoneyChart({ points, step }: { points: MoneyPoint[]; step: Step }) {
  return (
    <ChartCanvas className="h-60 w-full md:h-72">
      {({ width, height }) => (
        <BarChart width={width} height={height} data={points} barGap={2} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="date"
            tickFormatter={(date: string) => pointLabel(date, step)}
            tickLine={false}
            axisLine={{ stroke: "hsl(var(--border))" }}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            minTickGap={12}
          />
          <YAxis
            tickFormatter={(value: number) => formatCompactMoney(value)}
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
          />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted))", opacity: 0.6 }}
            content={<FinancialTooltip />}
            labelFormatter={(date: string) => `${step === "week" ? "Week of " : ""}${pointLabel(date, step)}`}
          />
          <Bar dataKey="revenue" name="Money in" fill="var(--money-in)" radius={[4, 4, 0, 0]} barSize={width > 560 ? 26 : 14} isAnimationActive={false} />
          <Bar dataKey="expense" name="Money out" fill="var(--money-out)" radius={[4, 4, 0, 0]} barSize={width > 560 ? 26 : 14} isAnimationActive={false} />
        </BarChart>
      )}
    </ChartCanvas>
  );
}
