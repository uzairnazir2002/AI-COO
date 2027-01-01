"use client";

import { Area, AreaChart, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";

import { gridProps, moneyAxisProps, xAxisProps } from "@/components/charts/axis";
import { ChartCanvas } from "@/components/charts/chart-canvas";
import { FinancialTooltip } from "@/components/charts/chart-tooltip";
import type { ForecastPoint } from "@/features/forecast/types";
import { formatMonth } from "@/lib/utils/format";

const chartClass = "h-60 w-full md:h-72";

export function CashChart({ points }: { points: ForecastPoint[] }) {
  return (
    <ChartCanvas className={chartClass}>
      {({ width, height }) => (
        <AreaChart width={width} height={height} data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" tickFormatter={formatMonth} {...xAxisProps} />
          <YAxis domain={[(lowest: number) => Math.min(0, lowest), "auto"]} {...moneyAxisProps} />
          <Tooltip content={<FinancialTooltip />} labelFormatter={(month: string) => `End of ${formatMonth(month)}`} />
          <Area dataKey="cash" name="Cash" stroke="var(--money-in)" strokeWidth={2} fill="var(--money-in)" fillOpacity={0.1} isAnimationActive={false} />
        </AreaChart>
      )}
    </ChartCanvas>
  );
}

export function MoneyOutlookChart({ points }: { points: ForecastPoint[] }) {
  return (
    <ChartCanvas className={chartClass}>
      {({ width, height }) => (
        <ComposedChart width={width} height={height} data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" tickFormatter={formatMonth} {...xAxisProps} />
          <YAxis domain={["auto", "auto"]} {...moneyAxisProps} />
          <Tooltip content={<FinancialTooltip />} labelFormatter={formatMonth} />
          <Area dataKey="range" stroke="none" fill="var(--money-in)" fillOpacity={0.15} tooltipType="none" activeDot={false} isAnimationActive={false} />
          <Line dataKey="revenue" name="Money in" stroke="var(--money-in)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
          <Line dataKey="expense" name="Money out" stroke="var(--money-out)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        </ComposedChart>
      )}
    </ChartCanvas>
  );
}
