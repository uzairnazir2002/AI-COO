"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { SectionHeader } from "@/components/common/section-header";
import { Panel } from "@/components/layout/panel";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useInventoryForecast, useInventoryItems } from "@/features/inventory/hooks";
import { ItemDrawer } from "@/features/inventory/panels/item-drawer";
import { AddItemDialog, ChangeStockDialog, OrderDialog } from "@/features/inventory/panels/stock-dialogs";
import { daysLeft, toStockRow } from "@/features/inventory/types";
import { canEdit } from "@/lib/auth/rbac";
import { useAppStore } from "@/store/appStore";

const order = { danger: 0, warning: 1, ok: 2 };
const badge = { danger: "destructive", warning: "warning", ok: "secondary" } as const;

export default function InventoryPage() {
  const editable = canEdit(useAppStore((s) => s.orgs.find((org) => org.org_id === s.selectedOrgId)?.role));
  const items = useInventoryItems(false);
  const forecast = useInventoryForecast(30, 30);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"add" | "change" | "order" | null>(null);

  const rows = (items.data ?? [])
    .map((item) => toStockRow(item, forecast.data?.items.find((entry) => entry.item_id === item.id)))
    .sort((a, b) => order[a.status.tone] - order[b.status.tone] || a.item.name.localeCompare(b.item.name));
  const open = rows.find((row) => row.item.id === openId) ?? null;
  const error = (items.error ?? forecast.error) as Error | null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Stock"
        description="What you have, and how long it lasts at the pace of the last 30 days."
        actions={
          editable ? (
            <Button onClick={() => setDialog("add")}>
              <Plus className="mr-2 h-4 w-4" />
              Add an item
            </Button>
          ) : null
        }
      />

      {error ? (
        <ErrorState
          title="The stock could not be loaded"
          description={error.message}
          onRetry={() => {
            void items.refetch();
            void forecast.refetch();
          }}
        />
      ) : items.isLoading || forecast.isLoading ? (
        <SkeletonPanel rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No items yet"
          description="Add the things you use or sell. You get an alert before one runs out."
          actions={editable ? [{ label: "Add an item", onClick: () => setDialog("add") }] : []}
        />
      ) : (
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-border">
            {rows.map((row) => {
              const days = daysLeft(row);
              return (
                <li key={row.item.id}>
                  <button
                    type="button"
                    data-testid="stock-row"
                    onClick={() => setOpenId(row.item.id)}
                    className="flex w-full items-center gap-4 px-5 py-4 text-left text-sm hover:bg-muted/40"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{row.item.name}</span>
                      <span className="block truncate text-muted-foreground">{days ? `Lasts ${days}` : row.item.sku}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold tabular-nums">{row.left.toLocaleString()} left</span>
                      <Badge className="mt-1" variant={badge[row.status.tone]}>{row.status.text}</Badge>
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <ItemDrawer
        row={dialog ? null : open}
        editable={editable}
        onClose={() => setOpenId(null)}
        onChangeStock={() => setDialog("change")}
        onOrder={() => setDialog("order")}
      />
      {dialog === "add" ? <AddItemDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "change" && open ? <ChangeStockDialog row={open} onClose={() => setDialog(null)} /> : null}
      {dialog === "order" && open ? <OrderDialog row={open} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
