"use client";

import { Area, AreaChart, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";

import { gridProps, moneyAxisProps, xAxisProps } from "@/components/charts/axis";
import { ChartCanvas } from "@/components/charts/chart-canvas";
import { ChartFrame } from "@/components/charts/chart-frame";
import { FinancialTooltip } from "@/components/charts/chart-tooltip";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import type { ForecastPoint } from "@/features/forecast/types";
import { formatMoney, formatMonth } from "@/lib/utils/format";

const chartClass = "h-60 w-full md:h-72";

function LegendItem({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

/** The sentence that answers the question the page is opened for. */
function outlook(points: ForecastPoint[]) {
  const last = points[points.length - 1];
  const empty = points.find((point) => point.cash < 0);
  if (empty) return { text: `At this pace your cash runs out in ${formatMonth(empty.month)}.`, bad: true };
  return { text: `At this pace you have about ${formatMoney(Math.round(last.cash))} at the end of ${formatMonth(last.month)}.`, bad: false };
}

export function OutlookPanel({ points, cashToday }: { points: ForecastPoint[]; cashToday: number }) {
  const { text, bad } = outlook(points);
  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader>
          <h2 className={bad ? "text-lg font-semibold text-danger" : "text-lg font-semibold"}>{text}</h2>
          <p className="text-sm text-muted-foreground">
            You have {formatMoney(cashToday)} today. The chart adds the expected profit or loss of each month. The rest of this month is not included.
          </p>
        </PanelHeader>
        <PanelBody>
          <ChartFrame className={chartClass} label="Expected cash chart" description="Cash at the end of each coming month. The same amounts are in the table below.">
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
          </ChartFrame>
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader>
          <h2 className="text-base font-semibold">Expected money in and out</h2>
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <LegendItem color="var(--money-in)">Money in</LegendItem>
            <LegendItem color="color-mix(in srgb, var(--money-in) 25%, transparent)">Likely range of money in</LegendItem>
            <LegendItem color="var(--money-out)">Money out</LegendItem>
          </div>
        </PanelHeader>
        <PanelBody className="space-y-4">
          <ChartFrame className={chartClass} label="Expected money in and out chart" description="Money in and money out for each coming month. The same amounts are in the table below.">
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
          </ChartFrame>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-right tabular-nums">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 text-left font-medium">Month</th>
                    <th className="py-1 pl-3 font-medium">Money in</th>
                    <th className="py-1 pl-3 font-medium">Money out</th>
                    <th className="py-1 pl-3 font-medium">Cash at the end</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => (
                    <tr key={point.month} className="border-t border-border">
                      <td className="whitespace-nowrap py-1.5 text-left">{formatMonth(point.month)}</td>
                      <td className="pl-3">{formatMoney(point.revenue)}</td>
                      <td className="pl-3">{formatMoney(point.expense)}</td>
                      <td className="pl-3">{formatMoney(point.cash)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </PanelBody>
      </Panel>
    </div>
  );
}
