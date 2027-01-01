"use client";

import { DetailDrawer } from "@/components/drawers/detail-drawer";
import { Button } from "@/components/ui/button";
import { daysLeft, type StockRow } from "@/features/inventory/types";
import { formatDate, formatMoney } from "@/lib/utils/format";

export function ItemDrawer({
  row,
  editable,
  onClose,
  onChangeStock,
  onOrder,
}: {
  row: StockRow | null;
  editable: boolean;
  onClose: () => void;
  onChangeStock: () => void;
  onOrder: () => void;
}) {
  const perDay = Number(row?.forecast?.units_per_day ?? 0);
  const facts: Array<[string, string]> = row
    ? [
        ["Code", row.item.sku],
        ["Used per day", perDay > 0 ? perDay.toLocaleString(undefined, { maximumFractionDigits: 1 }) : "Nothing used in 30 days"],
        ["Lasts", daysLeft(row) ?? "Not known yet"],
        ...(row.forecast?.projected_stockout_date && row.left > 0
          ? [["Runs out on", formatDate(row.forecast.projected_stockout_date)] as [string, string]]
          : []),
        ["On its way", Number(row.forecast?.inbound_open_qty ?? 0).toLocaleString()],
        ["Warn when fewer than", Number(row.item.reorder_point).toLocaleString()],
        ["Cost of one", formatMoney(row.item.unit_cost)],
      ]
    : [];

  return (
    <DetailDrawer open={Boolean(row)} onClose={onClose} title={row?.item.name ?? "Item"}>
      {row ? (
        <div className="space-y-5">
          <p>
            <span className="text-3xl font-semibold tabular-nums">{row.left.toLocaleString()}</span>
            <span className="ml-2 text-muted-foreground">left in stock</span>
          </p>
          {editable ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={onChangeStock}>Change stock</Button>
              <Button variant="outline" onClick={onOrder}>
                Note an order
              </Button>
            </div>
          ) : null}
          <dl className="divide-y divide-border rounded-xl border border-border text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 px-3 py-2.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </DetailDrawer>
  );
}
