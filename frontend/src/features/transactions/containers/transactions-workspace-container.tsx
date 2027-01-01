"use client";

import { useState } from "react";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type VisibilityState } from "@tanstack/react-table";

import { EmptyState } from "@/components/common/empty-state";
import { AdvancedFiltersPanel } from "@/components/data-surface/advanced-filters-panel";
import { ColumnVisibilityMenu } from "@/components/data-surface/column-visibility-menu";
import { SavedViewSelector } from "@/components/data-surface/saved-view-selector";
import { type TxFilters } from "@/components/common/filters-bar";
import { DetailDrawer } from "@/components/drawers/detail-drawer";
import { Panel } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import { useIsLgUp } from "@/lib/utils/use-is-md-up";
import type { Transaction } from "@/types/domain";
import { BulkRemapWorkspacePanel } from "@/features/transactions/panels/bulk-remap-workspace-panel";
import { BulkSelectionBar } from "@/features/transactions/panels/bulk-selection-bar";
import { CategoryBreakdownPanel } from "@/features/transactions/panels/category-breakdown-panel";
import { signedMoney } from "@/features/transactions/services/amount";
import { SelectedTransactionPanel } from "@/features/transactions/panels/selected-transaction-panel";

type BulkRemapState = {
  from_category: string;
  to_category: string;
  from_date: string;
  to_date: string;
};

type CategoryBreakdownRow = {
  category: string;
  value: number;
};

type SavedViewOption = {
  id: string;
  name: string;
};

export function TransactionsWorkspaceContainer({
  editable,
  filters,
  onFiltersChange,
  savedViews,
  activeSavedViewId,
  onSelectSavedView,
  onSaveSavedView,
  onDeleteSavedView,
  selectedCount,
  deletePending,
  remapPending,
  bulkRemapState,
  onBulkRemapStateChange,
  onDeleteSelected,
  onClearSelection,
  onRemap,
  total,
  isFetching,
  csvBusy,
  page,
  pageSize,
  onPrevPage,
  onNextPage,
  data,
  columns,
  onRowSelect,
  onAddTransaction,
  activeTransaction,
  onEditTransaction,
  categoryBreakdown,
  onSelectCategory,
}: {
  editable: boolean;
  filters: TxFilters;
  onFiltersChange: (next: TxFilters) => void;
  savedViews: SavedViewOption[];
  activeSavedViewId: string;
  onSelectSavedView: (id: string) => void;
  onSaveSavedView: (name: string, existingId?: string) => void;
  onDeleteSavedView: (id: string) => void;
  selectedCount: number;
  deletePending: boolean;
  remapPending: boolean;
  bulkRemapState: BulkRemapState;
  onBulkRemapStateChange: (next: BulkRemapState) => void;
  onDeleteSelected: () => Promise<void>;
  onClearSelection: () => void;
  onRemap: () => Promise<void>;
  total: number;
  isFetching: boolean;
  csvBusy: boolean;
  page: number;
  pageSize: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  data: Transaction[];
  columns: ColumnDef<Transaction, any>[];
  onRowSelect: (txId: string | null) => void;
  onAddTransaction: () => void;
  activeTransaction: Transaction | null;
  onEditTransaction: (tx: Transaction) => void;
  categoryBreakdown: CategoryBreakdownRow[];
  onSelectCategory: (category: string) => void;
}) {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const isLgUp = useIsLgUp();
  const table = useReactTable({
    data,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });
  const columnVisibilityItems = table
    .getAllLeafColumns()
    .map((column) => ({
      id: column.id,
      label: typeof column.columnDef.header === "string" ? column.columnDef.header : column.id,
      visible: column.getIsVisible(),
      canHide: column.getCanHide(),
    }))
    .filter((item) => item.id !== "select");

  const [firstShown, lastShown] = [(page - 1) * pageSize + 1, Math.min(page * pageSize, total)];

  return (
    <>
      <div className="space-y-3">
        <AdvancedFiltersPanel filters={filters} onChange={onFiltersChange} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SavedViewSelector
            views={savedViews}
            selectedId={activeSavedViewId}
            onSelect={onSelectSavedView}
            onSave={onSaveSavedView}
            onDelete={onDeleteSavedView}
          />
          {isLgUp ? (
            <ColumnVisibilityMenu
              items={columnVisibilityItems}
              onToggle={(columnId, visible) => table.getColumn(columnId)?.toggleVisibility(visible)}
            />
          ) : null}
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel className="overflow-hidden">
          {data.length === 0 && isFetching ? (
            <div className="space-y-2 p-4" aria-label="Loading">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          ) : data.length === 0 ? (
            <EmptyState
              className="border-0 shadow-none"
              title="Nothing found for these choices"
              description="Try other dates, or add money in or out."
              actions={editable ? [{ label: "Add transaction", onClick: onAddTransaction }] : []}
            />
          ) : isLgUp ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <th key={header.id} className={cn("px-4 py-2.5 font-medium", header.id === "amount" ? "text-right" : "text-left")}>
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-border">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} onClick={() => onRowSelect(row.original.id)} className="cursor-pointer hover:bg-muted/40">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className={cn("px-4 py-2.5", cell.column.id === "date" && "whitespace-nowrap", cell.column.id === "amount" && "whitespace-nowrap text-right font-medium tabular-nums")}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {data.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => onRowSelect(row.id)}
                    className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{row.vendor || row.category}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatDate(row.date)}
                        {row.vendor ? `, ${row.category}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-medium tabular-nums">{signedMoney(row)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {total > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-sm text-muted-foreground">
              <span>{csvBusy ? "Importing..." : isFetching ? "Updating..." : `${firstShown} to ${lastShown} of ${total.toLocaleString()}`}</span>
              {total > pageSize ? (
                <span className="flex gap-2">
                  <Button aria-label="Previous transactions page" variant="outline" size="sm" disabled={page <= 1} onClick={onPrevPage}>Back</Button>
                  <Button aria-label="Next transactions page" variant="outline" size="sm" disabled={page * pageSize >= total} onClick={onNextPage}>Next</Button>
                </span>
              ) : null}
            </div>
          ) : null}
        </Panel>

        <div className="space-y-4">
          <CategoryBreakdownPanel categoryBreakdown={categoryBreakdown} onSelect={onSelectCategory} />
          {editable ? (
            <BulkRemapWorkspacePanel pending={remapPending} state={bulkRemapState} onStateChange={onBulkRemapStateChange} onRemap={onRemap} />
          ) : null}
        </div>
      </div>

      <DetailDrawer open={Boolean(activeTransaction)} title="Transaction detail" onClose={() => onRowSelect(null)}>
        {activeTransaction ? (
          <SelectedTransactionPanel transaction={activeTransaction} editable={editable} onEdit={onEditTransaction} />
        ) : null}
      </DetailDrawer>

      {editable ? (
        <BulkSelectionBar
          selectedCount={selectedCount}
          deleting={deletePending}
          onDelete={onDeleteSelected}
          onClear={onClearSelection}
        />
      ) : null}
    </>
  );
}
