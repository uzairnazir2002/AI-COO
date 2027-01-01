"use client";

import { ErrorState } from "@/components/common/error-state";
import { Panel, PanelHeader } from "@/components/layout/panel";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { useWorkforceReportsSummary } from "@/features/reports/hooks";
import { formatRange } from "@/lib/utils/date-range";
import { formatMoney } from "@/lib/utils/format";
import { useAppStore } from "@/store/appStore";

/** Attendance, leave and pay for the dates chosen at the top of the page. */
export function TeamSummaryPanel() {
  const range = useAppStore((s) => s.globalDateRange);
  const summary = useWorkforceReportsSummary(range.from, range.to);

  if (summary.isLoading) return <SkeletonPanel rows={3} />;
  if (summary.error) {
    return <ErrorState title="The team summary could not be loaded" description={(summary.error as Error).message} onRetry={() => void summary.refetch()} />;
  }
  if (!summary.data) return null;

  const { attendance, leave, payroll, department_headcount: departments } = summary.data;
  const people = departments.reduce((sum, department) => sum + department.headcount, 0);
  const facts: Array<[string, string]> = [
    ["People", String(people)],
    ["Days worked", attendance.present_days.toLocaleString()],
    ["Days absent", attendance.absent_days.toLocaleString()],
    ["Late arrivals", attendance.late_incidents.toLocaleString()],
    ["Leave approved", leave.approved_requests_overlapping.toLocaleString()],
    ["Leave waiting for an answer", leave.pending_requests.toLocaleString()],
  ];
  // Pay is hidden from people who may not see salaries.
  if (payroll.total_net_pay_in_range !== null) facts.push(["Total pay", formatMoney(payroll.total_net_pay_in_range)]);

  return (
    <Panel id="workforce-summary" className="scroll-mt-24">
      <PanelHeader>
        <h2 className="text-base font-semibold">Your team</h2>
        <p className="text-sm text-muted-foreground">{formatRange(range.from, range.to)}</p>
      </PanelHeader>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
