"use client";

import { useId, useMemo, useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { useToast } from "@/components/common/use-toast";
import { SectionHeader } from "@/components/common/section-header";
import { PermissionState } from "@/components/states/permission-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetchRaw } from "@/lib/api/client";
import { apiPaths } from "@/lib/api/endpoints";
import { canEdit, isOwner } from "@/lib/auth/rbac";
import { formatDate, formatMoney, todayISO } from "@/lib/utils/format";
import {
  useApproveWorkforcePayrollPeriod,
  useCreateWorkforcePayrollAdjustment,
  useCreateWorkforcePayrollPeriod,
  useDeleteWorkforcePayrollAdjustment,
  useGenerateWorkforcePayrollDraft,
  useMarkPaidWorkforcePayrollPeriod,
  useWorkforceEmployees,
  useWorkforcePayrollEntries,
  useWorkforcePayrollPeriods,
  useWorkforcePayslipPreview,
} from "@/features/workforce/hooks";
import type { WorkforcePayrollAdjustment, WorkforcePayrollEntry } from "@/types/domain";
import { plainWords } from "@/lib/ux/labels";
import { useAppStore } from "@/store/appStore";

export default function WorkforcePayrollPage() {
  const { toast } = useToast();
  const selectedOrg = useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId));
  const orgId = useAppStore((s) => s.selectedOrgId);
  const role = selectedOrg?.role;
  const canMutate = canEdit(role);
  const canMarkPaid = isOwner(role);

  const periods = useWorkforcePayrollPeriods();
  const employees = useWorkforceEmployees({ include_inactive: false, limit: 5000 });

  const [activePeriodId, setActivePeriodId] = useState<string>("");
  const entries = useWorkforcePayrollEntries(activePeriodId);

  const createPeriod = useCreateWorkforcePayrollPeriod();
  const generate = useGenerateWorkforcePayrollDraft();
  const approve = useApproveWorkforcePayrollPeriod();
  const markPaid = useMarkPaidWorkforcePayrollPeriod();
  const [recordExpense, setRecordExpense] = useState(true);

  const employeeIndex = useMemo(
    () => new Map((employees.data ?? []).map((e) => [e.id, `${e.first_name} ${e.last_name}`])),
    [employees.data],
  );

  if (!orgId) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then you can work out pay here."
        actions={[{ label: "Back to Team", href: "/app/workforce" }]}
      />
    );
  }

  const topError =
    (periods.error as Error | undefined)?.message ||
    (employees.error as Error | undefined)?.message ||
    (entries.error as Error | undefined)?.message;
  if (topError) {
    return (
      <ErrorState
        title="Payroll could not be loaded"
        description={topError}
        onRetry={() => {
          void periods.refetch();
          void employees.refetch();
          void entries.refetch();
        }}
      />
    );
  }

  const selectedPeriod = (periods.data ?? []).find((p) => p.id === activePeriodId) ?? null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Payroll"
        description="The app works out the pay from the hours worked. You check it, approve it and pay it from your bank."
        actions={!canMutate ? <PermissionState message="You can look, but only an owner or editor can change this." /> : undefined}
      />

      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="grid gap-2">
          <p className="text-sm font-medium">Payroll period</p>
          <div className="flex flex-wrap gap-2">
            <div className="w-full sm:w-[280px]">
              <Select value={activePeriodId} onValueChange={setActivePeriodId}>
                <SelectTrigger aria-label="Choose a period"><SelectValue placeholder="Choose a period" /></SelectTrigger>
                <SelectContent>
                  {(periods.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {formatDate(p.start_date)} to {formatDate(p.end_date)} ({plainWords(p.status)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {canMutate ? (
              <NewPeriodDialog
                onCreate={async (start_date, end_date) => {
                  const created = await createPeriod.mutateAsync({ start_date, end_date });
                  setActivePeriodId(created.id);
                }}
                pending={createPeriod.isPending}
              />
            ) : null}
          </div>
        </div>

        {selectedPeriod ? (
          <div className="flex flex-wrap gap-2">
            {canMutate ? (
              <>
                <Button
                  variant="outline"
                  disabled={generate.isPending || selectedPeriod.status !== "DRAFT"}
                  onClick={async () => {
                    try {
                      await generate.mutateAsync({ payroll_period_id: selectedPeriod.id, overtime_multiplier: "1.5" });
                    } catch (err) {
                      toast({
                        title: err instanceof Error ? err.message : "The pay could not be worked out",
                        variant: "danger",
                      });
                    }
                  }}
                >
                  Work out pay
                </Button>
                <Button
                  variant="outline"
                  disabled={approve.isPending || selectedPeriod.status !== "DRAFT"}
                  onClick={async () => {
                    try {
                      await approve.mutateAsync(selectedPeriod.id);
                    } catch (err) {
                      toast({
                        title: err instanceof Error ? err.message : "It could not be approved",
                        variant: "danger",
                      });
                    }
                  }}
                >
                  Approve
                </Button>
                {canMarkPaid && selectedPeriod.status === "APPROVED" ? (
                  <label className="flex w-full items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={recordExpense}
                      onChange={(event) => setRecordExpense(event.target.checked)}
                    />
                    <span>
                      Also add the total to expenses
                      <span className="block text-xs text-muted-foreground">
                        Turn this off if your bank connection or an import already brings in this payment.
                      </span>
                    </span>
                  </label>
                ) : null}
                {canMarkPaid ? (
                  <Button
                    variant="outline"
                    disabled={markPaid.isPending || selectedPeriod.status !== "APPROVED"}
                    onClick={async () => {
                      try {
                        const paid = await markPaid.mutateAsync({ periodId: selectedPeriod.id, recordExpense });
                        toast({
                          title: paid.expense_transaction_id
                            ? "Payroll paid and added to expenses"
                            : "Payroll paid. Nothing was added to expenses",
                        });
                      } catch (err) {
                        toast({
                          title: err instanceof Error ? err.message : "It could not be marked as paid",
                          variant: "danger",
                        });
                      }
                    }}
                  >
                    Mark as paid
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button
              variant="outline"
              onClick={() => {
                void downloadPayrollCsv(selectedPeriod.id).catch((err) => {
                  toast({
                    title: err instanceof Error ? err.message : "The list could not be downloaded",
                    variant: "danger",
                  });
                });
              }}
            >
              Download the list
            </Button>
            {selectedPeriod.status === "APPROVED" && canMutate && !canMarkPaid ? (
              <p className="w-full text-xs text-muted-foreground md:w-auto md:self-center">
                Only an owner can mark this period as paid.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {!activePeriodId ? (
        <EmptyState
          title="Choose a period"
          description="Or add a new one, such as this month."
        />
      ) : entries.isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : (entries.data ?? []).length === 0 ? (
        <EmptyState
          title="No pay worked out yet"
          description={selectedPeriod?.status === "DRAFT" ? "Press Work out pay." : "There is nothing in this period."}
        />
      ) : (
        <div className="grid gap-3">
          {(entries.data ?? []).map((e) => (
            <PayrollEntryCard
              key={e.id}
              employeeName={employeeIndex.get(e.employee_id) ?? e.employee_id}
              periodId={activePeriodId}
              entry={e}
              canMutate={canMutate && selectedPeriod?.status === "DRAFT"}
              canRemoveAdjustments={canMutate && selectedPeriod?.status === "DRAFT"}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function NewPeriodDialog({ onCreate, pending }: { onCreate: (start: string, end: string) => Promise<unknown>; pending: boolean }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState(todayISO());
  const startId = useId();
  const endId = useId();
  const { toast } = useToast();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">New period</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a period</DialogTitle></DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-2">
            <label htmlFor={startId} className="text-sm font-medium">
              Start date
            </label>
            <Input id={startId} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <label htmlFor={endId} className="text-sm font-medium">
              End date
            </label>
            <Input id={endId} type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <Button
            disabled={pending || !start || !end}
            onClick={async () => {
              try {
                await onCreate(start, end);
                setOpen(false);
              } catch (err) {
                toast({
                  title: err instanceof Error ? err.message : "The period could not be added",
                  variant: "danger",
                });
              }
            }}
          >
            Create
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

async function downloadPayrollCsv(periodId: string) {
  const path = apiPaths.workforcePayrollExport(periodId);
  const res = await apiFetchRaw(path);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `payroll-${periodId}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function downloadPayrollPdf(entryId: string) {
  const path = apiPaths.workforcePayrollPayslipPdf(entryId);
  const res = await apiFetchRaw(path);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `payslip-${entryId}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

function moneyOrDash(value: string | null | undefined) {
  if (value == null || value === "") return "—";
  return formatMoney(value);
}

function PayrollEntryCard({
  employeeName,
  periodId,
  entry,
  canMutate,
  canRemoveAdjustments,
}: {
  employeeName: string;
  periodId: string;
  entry: WorkforcePayrollEntry;
  canMutate: boolean;
  canRemoveAdjustments: boolean;
}) {
  const { toast } = useToast();
  const payslip = useWorkforcePayslipPreview(entry.id);
  const createAdj = useCreateWorkforcePayrollAdjustment();
  const deleteAdj = useDeleteWorkforcePayrollAdjustment();

  const [kind, setKind] = useState("BONUS");
  const [amount, setAmount] = useState("0");
  const [label, setLabel] = useState("");

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="truncate">{employeeName}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {entry.salary_type === "HOURLY" ? "Paid by the hour" : "Fixed salary"}{entry.payable_hours != null ? `, ${Number(entry.payable_hours)} hours` : ""}{entry.overtime_minutes >= 30 ? `, ${Math.round(entry.overtime_minutes / 60)} overtime` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted-foreground">To pay</p>
          <p className="text-lg font-semibold">{moneyOrDash(entry.net_pay)}</p>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div
          className={`grid gap-2 text-sm ${entry.salary_type === "SALARIED" ? "md:grid-cols-4" : "md:grid-cols-3"}`}
        >
          <Detail label="Before changes" value={moneyOrDash(entry.gross_pay)} />
          {entry.salary_type === "SALARIED" ? (
            <Detail label="Unpaid leave" value={moneyOrDash(entry.unpaid_leave_deduction)} />
          ) : null}
          <Detail label="Extra or less" value={moneyOrDash(entry.adjustments_total)} />
          <Detail label="To pay" value={moneyOrDash(entry.net_pay)} />
        </div>

        {canMutate ? (
          <div className="grid gap-2 rounded-xl border border-border/70 bg-card p-3 md:grid-cols-[160px_140px_1fr_auto]">
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger aria-label="Add or take off"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["BONUS", "DEDUCTION", "ADVANCE", "REIMBURSEMENT"].map((k) => (
                  <SelectItem key={k} value={k}>{k}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Amount" />
            <Input aria-label="What for?" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="What for? (optional)" />
            <Button
              disabled={createAdj.isPending}
              onClick={async () => {
                try {
                  await createAdj.mutateAsync({
                    payroll_period_id: periodId,
                    payroll_entry_id: entry.id,
                    employee_id: entry.employee_id,
                    kind,
                    amount,
                    label: label || null,
                  });
                  setAmount("0");
                  setLabel("");
                } catch (err) {
                  toast({
                    title: err instanceof Error ? err.message : "It could not be added",
                    variant: "danger",
                  });
                }
              }}
            >
              Add
            </Button>
          </div>
        ) : null}

        {payslip.isLoading ? (
          <Skeleton className="h-20 w-full rounded-xl" />
        ) : payslip.data ? (
          <PayslipPreviewBlock
            preview={payslip.data}
            periodId={periodId}
            payrollEntryId={entry.id}
            canRemoveAdjustments={canRemoveAdjustments}
            deleteAdj={deleteAdj}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function PayslipPreviewBlock({
  preview,
  periodId,
  payrollEntryId,
  canRemoveAdjustments,
  deleteAdj,
}: {
  preview: { period: { start_date: string; end_date: string; status: string }; entry: WorkforcePayrollEntry; adjustments: WorkforcePayrollAdjustment[] };
  periodId: string;
  payrollEntryId: string;
  canRemoveAdjustments: boolean;
  deleteAdj: ReturnType<typeof useDeleteWorkforcePayrollAdjustment>;
}) {
  const { toast } = useToast();
  const e = preview.entry;
  return (
    <div className="rounded-xl border border-border/70 bg-card p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-foreground">Payslip</p>
          <p className="mt-1 text-muted-foreground">
            {formatDate(preview.period.start_date)} to {formatDate(preview.period.end_date)}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void downloadPayrollPdf(payrollEntryId).catch((err) => {
              toast({
                title: err instanceof Error ? err.message : "The payslip could not be downloaded",
                variant: "danger",
              });
            });
          }}
        >
          Download payslip
        </Button>
      </div>
      <div className={`mt-3 grid gap-2 ${e.salary_type === "SALARIED" ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <Detail label="Before changes" value={moneyOrDash(e.gross_pay)} />
        {e.salary_type === "SALARIED" ? <Detail label="Unpaid leave" value={moneyOrDash(e.unpaid_leave_deduction)} /> : null}
        <Detail label="Extra or less" value={moneyOrDash(e.adjustments_total)} />
        <Detail label="To pay" value={moneyOrDash(e.net_pay)} />
      </div>
      <p className="mt-3 text-xs font-medium text-muted-foreground">Extra or less</p>
      {preview.adjustments.length === 0 ? (
        <p className="mt-1 text-muted-foreground">Nothing added or taken off.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {preview.adjustments.map((adj) => (
            <li key={adj.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2">
              <span>
                <span className="font-medium text-foreground">{plainWords(adj.kind)}</span>
                {adj.label ? <span className="text-muted-foreground"> · {adj.label}</span> : null}
              </span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{adj.amount != null ? formatMoney(adj.amount) : "—"}</span>
                {canRemoveAdjustments ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-destructive hover:text-destructive"
                    disabled={deleteAdj.isPending}
                    onClick={async () => {
                      try {
                        await deleteAdj.mutateAsync({
                          adjustment_id: adj.id,
                          payroll_period_id: periodId,
                          payroll_entry_id: payrollEntryId,
                        });
                      } catch (err) {
                        toast({
                          title: err instanceof Error ? err.message : "It could not be removed",
                          variant: "danger",
                        });
                      }
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 truncate font-medium">{value}</p>
    </div>
  );
}

