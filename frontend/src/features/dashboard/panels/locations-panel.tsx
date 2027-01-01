"use client";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import type { LocationBenchmarkResponse } from "@/lib/api/schemas";
import { toNumber } from "@/lib/utils/chart";
import { formatMoney } from "@/lib/utils/format";

export function LocationsPanel({ rows }: { rows: LocationBenchmarkResponse["locations"] }) {
  return (
    <Panel>
      <PanelHeader>
        <h2 className="text-base font-semibold">Locations compared</h2>
      </PanelHeader>
      <PanelBody className="overflow-x-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="pb-2 text-left font-medium">Location</th>
              <th className="pb-2 pl-3 font-medium">Money in</th>
              <th className="pb-2 pl-3 font-medium">Money out</th>
              <th className="pb-2 pl-3 font-medium">Profit</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 8).map((row) => (
              <tr key={row.location_id ?? "none"} className="border-t border-border">
                <td className="py-2 text-left font-medium">{row.location_id ? row.location_name : "No location"}</td>
                <td className="pl-3">{formatMoney(toNumber(row.revenue))}</td>
                <td className="pl-3">{formatMoney(toNumber(row.expense))}</td>
                <td className="pl-3 font-medium">{formatMoney(toNumber(row.net))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PanelBody>
    </Panel>
  );
}
