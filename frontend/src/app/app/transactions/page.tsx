"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { useRouter } from "next/navigation";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { type TxFilters } from "@/components/common/filters-bar";
import { SectionHeader } from "@/components/common/section-header";
import { RowActionMenu } from "@/components/data-surface/row-action-menu";
import { useToast } from "@/components/common/use-toast";
import { TabNav } from "@/components/layout/tab-nav";
import { Panel, PanelBody } from "@/components/layout/panel";
import { ApiError } from "@/lib/api/client";
import { canEdit } from "@/lib/auth/rbac";
import { buildCategoryBreakdown } from "@/lib/utils/chart";
import { defaultDateRange } from "@/lib/utils/date-range";
import { formatDate, todayISO } from "@/lib/utils/format";
import { useAppStore } from "@/store/appStore";
import type { Transaction } from "@/types/domain";
import { TransactionsWorkspaceContainer } from "@/features/transactions/containers/transactions-workspace-container";
import { ImportHistoryPanel } from "@/features/transactions/panels/import-history-panel";
import { signedMoney } from "@/features/transactions/services/amount";
import { CreateTransactionDialog } from "@/features/transactions/panels/create-transaction-dialog";
import { EditTransactionDialog } from "@/features/transactions/panels/edit-transaction-dialog";
import { TransactionsImportDialog } from "@/features/transactions/panels/transactions-import-dialog";
import { autoDetectMapping, csvFields, csvMaxBytes, type CsvMapping, type CsvRawRow, mappingToApiPayload, parseCsvContent } from "@/features/transactions/services/csv";
import { loadSavedTransactionViews, persistActiveTransactionView, persistSavedTransactionViews, type SavedTransactionView } from "@/features/transactions/services/saved-views";
import {
  useCreateImportProfile,
  useDeleteImportProfile,
  downloadImportErrors,
  importCsv,
  useImportProfiles,
  useBulkRemapCategory,
  useCreateTransaction,
  useUpdateImportProfile,
  useDeleteTransaction,
  useImportHistory,
  useTransactions,
  useUpdateTransaction,
} from "@/features/transactions/hooks";

const helper = createColumnHelper<Transaction>();

export default function TransactionsPage() {
  const router = useRouter();
  const role = useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId)?.role);
  const orgId = useAppStore((s) => s.selectedOrgId);
  const selectedLocationId = useAppStore((s) => s.selectedLocationId);
  const editable = canEdit(role);
  const toast = useToast();

  const [filters, setFilters] = useState<TxFilters>({ from: defaultDateRange().from, to: todayISO(), type: "", category: "", q: "" });
  const [savedViews, setSavedViews] = useState<SavedTransactionView[]>([]);
  const [activeSavedViewId, setActiveSavedViewId] = useState("");
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [workspaceTab, setWorkspaceTab] = useState<"transactions" | "imports">("transactions");
  const [activeTxId, setActiveTxId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<Transaction | null>(null);
  const [newTx, setNewTx] = useState({ date: todayISO(), amount: "", type: "EXPENSE", category: "Misc", vendor: "", notes: "" });
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<CsvRawRow[]>([]);
  const [csvPreview, setCsvPreview] = useState<{ rows: number; detected_duplicates: number } | null>(null);
  const [mapping, setMapping] = useState<CsvMapping>({
    date: "",
    amount: "",
    type: "",
    category: "",
    vendor: "",
    notes: "",
    location: "",
  });
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [profileName, setProfileName] = useState("");
  const [profileShared, setProfileShared] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [bulkRemapState, setBulkRemapState] = useState({ from_category: "", to_category: "", from_date: filters.from, to_date: filters.to });

  const pageSize = 100;
  const query = useTransactions({ ...filters, page, page_size: pageSize });
  const importHistory = useImportHistory(1, 20);
  const createTx = useCreateTransaction();
  const updateTx = useUpdateTransaction();
  const deleteTx = useDeleteTransaction();
  const bulkRemap = useBulkRemapCategory();
  const profiles = useImportProfiles();
  const createProfile = useCreateImportProfile();
  const updateProfile = useUpdateImportProfile();
  const deleteProfile = useDeleteImportProfile();

  const data = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const total = query.data?.total ?? 0;
  const requiredMissing = csvFields.filter((field) => field.required && !mapping[field.key]).map((field) => field.label);
  const selectedProfile = profiles.data?.find((p) => p.id === selectedProfileId) || null;
  const activeTransaction = data.find((item) => item.id === activeTxId) ?? null;

  const mappedPreviewRows = useMemo(
    () =>
      csvRows.slice(0, 10).map((row) => ({
        date: mapping.date ? row[mapping.date] ?? "" : "",
        amount: mapping.amount ? row[mapping.amount] ?? "" : "",
        type: mapping.type ? row[mapping.type] ?? "" : "",
        category: mapping.category ? row[mapping.category] ?? "" : "",
        vendor: mapping.vendor ? row[mapping.vendor] ?? "" : "",
        notes: mapping.notes ? row[mapping.notes] ?? "" : "",
        location: mapping.location ? row[mapping.location] ?? "" : "",
      })),
    [csvRows, mapping],
  );

  const localDupes = useMemo(() => {
    if (csvRows.length === 0 || requiredMissing.length > 0) return 0;
    const seen = new Set<string>();
    let dupes = 0;
    for (const row of csvRows) {
      const key = `${row[mapping.date] || ""}|${row[mapping.amount] || ""}|${row[mapping.type] || ""}|${row[mapping.category] || ""}|${row[mapping.location] || ""}|${row[mapping.vendor] || ""}`;
      if (seen.has(key)) dupes += 1;
      seen.add(key);
    }
    return dupes;
  }, [csvRows, mapping, requiredMissing.length]);

  const categoryBreakdown = useMemo(
    () =>
      buildCategoryBreakdown(
        data
          .filter((row) => row.type === "EXPENSE")
          .map((row) => ({ category: row.category, amount: row.amount })),
        8,
      ),
    [data],
  );

  const handleApiError = useCallback((error: unknown, fallbackTitle: string) => {
    if (error instanceof ApiError) {
      toast.toast({ title: fallbackTitle, description: error.message || `Request failed (${error.status})`, variant: "danger" });
      return;
    }
    toast.toast({ title: fallbackTitle, description: "Something went wrong. Please try again.", variant: "danger" });
  }, [toast]);

  async function handleCsvFile(file: File | null) {
    setCsvFile(file);
    setCsvPreview(null);
    if (!file) {
      setCsvHeaders([]);
      setCsvRows([]);
      setMapping({ date: "", amount: "", type: "", category: "", vendor: "", notes: "", location: "" });
      return;
    }
    if (file.size > csvMaxBytes) {
      toast.toast({ title: "The file is too large", description: `It can be up to ${Math.floor(csvMaxBytes / 1024 / 1024)} MB.`, variant: "danger" });
      setCsvFile(null);
      setCsvHeaders([]);
      setCsvRows([]);
      setMapping({ date: "", amount: "", type: "", category: "", vendor: "", notes: "", location: "" });
      return;
    }
    const text = await file.text();
    const parsed = parseCsvContent(text);
    setCsvHeaders(parsed.headers);
    setCsvRows(parsed.rows);
    setMapping(autoDetectMapping(parsed.headers));
    setSelectedProfileId("");
  }

  const columns = useMemo(
    () => [
      helper.display({
        id: "select",
        enableHiding: false,
        header: () =>
          editable ? (
            <input
              aria-label="Select all rows"
              type="checkbox"
              checked={data.length > 0 && selectedIds.size === data.length}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setSelectedIds(e.target.checked ? new Set(data.map((row) => row.id)) : new Set())}
            />
          ) : null,
        cell: ({ row }) =>
          editable ? (
            <input
              aria-label={`Select ${row.original.category}, ${formatDate(row.original.date)}`}
              type="checkbox"
              checked={selectedIds.has(row.original.id)}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (e.target.checked) next.add(row.original.id);
                  else next.delete(row.original.id);
                  return next;
                });
              }}
            />
          ) : null,
      }),
      helper.accessor("date", { header: "Date", cell: (info) => formatDate(info.getValue()) }),
      helper.accessor("type", { header: "Type", cell: (info) => (info.getValue() === "REVENUE" ? "Money in" : "Money out") }),
      helper.accessor("category", { header: "Category" }),
      helper.accessor("vendor", { header: "Who" }),
      helper.accessor("amount", { header: "Amount", cell: (info) => signedMoney(info.row.original) }),
      helper.display({
        id: "actions",
        header: "Actions",
        cell: ({ row }) =>
          editable ? (
            <RowActionMenu
              triggerAriaLabel={`Actions for ${row.original.category}, ${formatDate(row.original.date)}`}
              actions={[
                {
                  id: "edit",
                  label: "Edit",
                  onSelect: () => setEditingRow(row.original),
                },
                {
                  id: "delete",
                  label: "Delete",
                  onSelect: () => {
                    void (async () => {
                      try {
                        await deleteTx.mutateAsync(row.original.id);
                        toast.toast({ title: "Deleted" });
                      } catch (error) {
                        handleApiError(error, "It could not be deleted");
                      }
                    })();
                  },
                },
              ]}
            />
          ) : null,
      }),
    ],
    [data, deleteTx, editable, handleApiError, selectedIds, toast],
  );
  const csvStep = !csvFile ? 1 : requiredMissing.length > 0 ? 2 : !csvPreview ? 3 : 4;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const searchParams = new URLSearchParams(window.location.search);
    const action = searchParams.get("action");
    const tab = searchParams.get("tab");
    if (tab === "transactions" || tab === "imports") {
      setWorkspaceTab(tab);
      router.replace("/app/transactions");
    }
    if (action === "compose") {
      setComposeOpen(true);
      router.replace("/app/transactions");
    }
    if (action === "import") {
      setImportOpen(true);
      router.replace("/app/transactions");
    }
  }, [router]);

  useEffect(() => {
    if (typeof window === "undefined" || !orgId) return;
    const { views, activeViewId } = loadSavedTransactionViews(orgId);
    setSavedViews(views);
    setActiveSavedViewId(activeViewId);
    const activeView = views.find((view) => view.id === activeViewId);
    if (activeView) {
      setFilters(activeView.filters);
      setPage(1);
      setBulkRemapState((prev) => ({
        ...prev,
        from_date: activeView.filters.from,
        to_date: activeView.filters.to,
      }));
    }
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    persistSavedTransactionViews(orgId, savedViews);
  }, [orgId, savedViews]);

  useEffect(() => {
    if (!orgId) return;
    persistActiveTransactionView(orgId, activeSavedViewId);
  }, [activeSavedViewId, orgId]);

  const applyFilters = useCallback((next: TxFilters) => {
    setFilters(next);
    setPage(1);
    setBulkRemapState((prev) => ({ ...prev, from_date: next.from, to_date: next.to }));
  }, []);

  const handleSelectSavedView = useCallback((viewId: string) => {
    setActiveSavedViewId(viewId);
    if (!viewId) return;
    const selected = savedViews.find((view) => view.id === viewId);
    if (!selected) return;
    applyFilters(selected.filters);
  }, [applyFilters, savedViews]);

  const handleSaveSavedView = useCallback((name: string, existingId?: string) => {
    if (!orgId) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    if (existingId) {
      setSavedViews((prev) =>
        prev.map((view) =>
          view.id === existingId
            ? { ...view, name: trimmed, filters: { ...filters } }
            : view,
        ),
      );
      setActiveSavedViewId(existingId);
      toast.toast({ title: "View saved" });
      return;
    }
    const newView: SavedTransactionView = {
      id: `view-${Date.now().toString(36)}`,
      name: trimmed,
      filters: { ...filters },
    };
    setSavedViews((prev) => [newView, ...prev]);
    setActiveSavedViewId(newView.id);
    toast.toast({ title: "View saved" });
  }, [filters, orgId, toast]);

  const handleDeleteSavedView = useCallback((viewId: string) => {
    setSavedViews((prev) => prev.filter((view) => view.id !== viewId));
    setActiveSavedViewId((prev) => (prev === viewId ? "" : prev));
    toast.toast({ title: "View deleted" });
  }, [toast]);

  const handleDeleteSelected = useCallback(async () => {
    try {
      await Promise.all(Array.from(selectedIds).map((id) => deleteTx.mutateAsync(id)));
      setSelectedIds(new Set());
      toast.toast({ title: "Selected transactions deleted" });
    } catch (error) {
      handleApiError(error, "They could not all be deleted");
    }
  }, [deleteTx, handleApiError, selectedIds, toast]);

  const handleBulkRemap = useCallback(async () => {
    if (!orgId) return;
    try {
      const result = await bulkRemap.mutateAsync({
        org_id: orgId,
        from_category: bulkRemapState.from_category,
        to_category: bulkRemapState.to_category,
        from_date: bulkRemapState.from_date || undefined,
        to_date: bulkRemapState.to_date || undefined,
      });
      toast.toast({
        title: "Category renamed",
        description: `${result.updated_count} ${result.updated_count === 1 ? "row was" : "rows were"} changed.`,
      });
    } catch (error) {
      handleApiError(error, "The category could not be renamed");
    }
  }, [bulkRemap, bulkRemapState, handleApiError, orgId, toast]);

  const handleDownloadImportErrors = useCallback(async (importId: string) => {
    if (!orgId) return;
    try {
      const blob = await downloadImportErrors(importId, orgId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `import-errors-${importId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      handleApiError(error, "The list of problems could not be downloaded");
    }
  }, [handleApiError, orgId]);

  if (!orgId) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then you can add your income and expenses here."
        actions={[{ label: "Add a business", href: "/app/orgs" }]}
      />
    );
  }

  if (query.error) {
    return <ErrorState description={String((query.error as Error).message || query.error)} onRetry={() => void query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Money"
        description="Everything that came in and went out."
        actions={
          editable ? (
            <>
              <TransactionsImportDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                csvStep={csvStep}
                onFileSelected={handleCsvFile}
                csvHeaders={csvHeaders}
                selectedProfileId={selectedProfileId}
                onSelectProfile={(value) => {
                  if (value === "__none__") {
                    setSelectedProfileId("");
                    return;
                  }
                  const profile = profiles.data?.find((p) => p.id === value);
                  if (!profile) return;
                  setSelectedProfileId(profile.id);
                  setProfileName(profile.name);
                  setProfileShared(profile.user_id === null);
                  setMapping((prev) => ({ ...prev, ...(profile.column_map as Partial<CsvMapping>) }));
                }}
                profiles={profiles.data || []}
                profileName={profileName}
                setProfileName={setProfileName}
                profileShared={profileShared}
                setProfileShared={setProfileShared}
                onDeleteProfile={async () => {
                  if (!selectedProfileId) return;
                  try {
                    await deleteProfile.mutateAsync(selectedProfileId);
                    setSelectedProfileId("");
                    toast.toast({ title: "Column setup deleted" });
                  } catch (error) {
                    handleApiError(error, "The column setup could not be deleted");
                  }
                }}
                onSaveProfile={async () => {
                  const payload = {
                    name: profileName.trim(),
                    column_map: mappingToApiPayload(mapping),
                    shared: profileShared,
                  };
                  try {
                    if (selectedProfileId) {
                      const saved = await updateProfile.mutateAsync({ profile_id: selectedProfileId, ...payload });
                      setSelectedProfileId(saved.id);
                      toast.toast({ title: "Column setup saved" });
                    } else {
                      const saved = await createProfile.mutateAsync(payload);
                      setSelectedProfileId(saved.id);
                      toast.toast({ title: "Column setup saved" });
                    }
                  } catch (error) {
                    handleApiError(error, "The column setup could not be saved");
                  }
                }}
                saveProfilePending={createProfile.isPending || updateProfile.isPending}
                deleteProfilePending={deleteProfile.isPending}
                mapping={mapping}
                setMapping={setMapping}
                requiredMissing={requiredMissing}
                selectedProfileExists={Boolean(selectedProfile)}
                previewRows={mappedPreviewRows}
                csvPreview={csvPreview}
                localDupes={localDupes}
                csvBusy={csvBusy}
                onPreview={async () => {
                  if (!csvFile || requiredMissing.length > 0) return;
                  setCsvBusy(true);
                  try {
                    const out = await importCsv(orgId, csvFile, selectedProfileId ? undefined : mappingToApiPayload(mapping), false, selectedProfileId || undefined);
                    setCsvPreview(out.preview);
                  } catch (error) {
                    handleApiError(error, "The file could not be checked");
                  } finally {
                    setCsvBusy(false);
                  }
                }}
                onConfirm={async () => {
                  if (!csvFile || requiredMissing.length > 0) return;
                  if (!csvPreview) {
                    toast.toast({ title: "Check the file first", description: "Press Check the file, then Import.", variant: "warning" });
                    return;
                  }
                  setCsvBusy(true);
                  try {
                    const out = await importCsv(orgId, csvFile, selectedProfileId ? undefined : mappingToApiPayload(mapping), true, selectedProfileId || undefined);
                    setCsvPreview(out.preview);
                    toast.toast({
                      title: "File imported",
                      description: `${out.inserted_count} ${out.inserted_count === 1 ? "row was" : "rows were"} added.`,
                    });
                    void query.refetch();
                    void importHistory.refetch();
                    setImportOpen(false);
                  } catch (error) {
                    handleApiError(error, "The file could not be imported");
                  } finally {
                    setCsvBusy(false);
                  }
                }}
              />

              <CreateTransactionDialog
                open={composeOpen}
                onOpenChange={setComposeOpen}
                draft={newTx}
                onDraftChange={setNewTx}
                onSubmit={async () => {
                  try {
                    const amount = Number(newTx.amount);
                    if (!Number.isFinite(amount)) {
                      throw new ApiError("Enter the amount as a number, for example 12.34.", 400);
                    }
                    if (!newTx.date) {
                      throw new ApiError("Date is required.", 400);
                    }
                    if (!newTx.category.trim()) {
                      throw new ApiError("Category is required.", 400);
                    }
                    await createTx.mutateAsync({
                      org_id: orgId,
                      location_id: selectedLocationId || null,
                      date: newTx.date,
                      amount: newTx.amount,
                      type: newTx.type as "REVENUE" | "EXPENSE",
                      category: newTx.category,
                      vendor: newTx.vendor || null,
                      notes: newTx.notes || null,
                    });
                    setNewTx({ date: todayISO(), amount: "", type: "EXPENSE", category: "Misc", vendor: "", notes: "" });
                    toast.toast({ title: "Transaction added" });
                    setComposeOpen(false);
                  } catch (error) {
                    handleApiError(error, "It could not be added");
                  }
                }}
              />
            </>
          ) : undefined
        }
      />

      {!editable ? (
        <Panel>
          <PanelBody className="text-sm text-muted-foreground">You can look at everything here. An owner or editor can add or change it.</PanelBody>
        </Panel>
      ) : null}

      <TabNav
        active={workspaceTab}
        onChange={(value) => setWorkspaceTab(value as "transactions" | "imports")}
        items={[
          { id: "transactions", label: "Transactions" },
          { id: "imports", label: "Imported files" },
        ]}
      />

      {workspaceTab === "transactions" ? (
        <TransactionsWorkspaceContainer
          editable={editable}
          filters={filters}
          onFiltersChange={applyFilters}
          savedViews={savedViews.map((view) => ({ id: view.id, name: view.name }))}
          activeSavedViewId={activeSavedViewId}
          onSelectSavedView={handleSelectSavedView}
          onSaveSavedView={handleSaveSavedView}
          onDeleteSavedView={handleDeleteSavedView}
          selectedCount={selectedIds.size}
          deletePending={deleteTx.isPending}
          remapPending={bulkRemap.isPending}
          bulkRemapState={bulkRemapState}
          onBulkRemapStateChange={setBulkRemapState}
          onDeleteSelected={handleDeleteSelected}
          onClearSelection={() => setSelectedIds(new Set())}
          onRemap={handleBulkRemap}
          total={total}
          isFetching={query.isFetching}
          csvBusy={csvBusy}
          page={page}
          pageSize={pageSize}
          onPrevPage={() => setPage((p) => p - 1)}
          onNextPage={() => setPage((p) => p + 1)}
          data={data}
          columns={columns}
          onRowSelect={setActiveTxId}
          onAddTransaction={() => setComposeOpen(true)}
          activeTransaction={activeTransaction}
          onEditTransaction={setEditingRow}
          categoryBreakdown={categoryBreakdown}
          onSelectCategory={(category) => {
            setFilters((prev) => ({ ...prev, category }));
            setPage(1);
          }}
        />
      ) : null}

      {workspaceTab === "imports" ? (
        <ImportHistoryPanel
          items={importHistory.data?.items ?? []}
          onDownloadErrors={handleDownloadImportErrors}
          onImport={editable ? () => setImportOpen(true) : undefined}
        />
      ) : null}

      <EditTransactionDialog
        transaction={editingRow}
        onClose={() => setEditingRow(null)}
        onSave={async (payload) => {
          if (!editingRow) return;
          try {
            const amount = Number(payload.amount);
            if (!Number.isFinite(amount)) {
              throw new ApiError("Enter the amount as a number, for example 12.34.", 400);
            }
            if (!payload.date) {
              throw new ApiError("Date is required.", 400);
            }
            if (!payload.category.trim()) {
              throw new ApiError("Category is required.", 400);
            }
            await updateTx.mutateAsync({
              id: editingRow.id,
              payload,
            });
            toast.toast({ title: "Saved" });
            setEditingRow(null);
          } catch (error) {
            handleApiError(error, "It could not be saved");
          }
        }}
      />
    </div>
  );
}
