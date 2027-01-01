"use client";

import Link from "next/link";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import type { WorkforceDashboardIntelResponse } from "@/lib/api/schemas";

export function TeamPanel({ team }: { team?: WorkforceDashboardIntelResponse }) {
  const rows: Array<[string, number, string]> = team
    ? [
        ["At work today", team.present_today, "/app/workforce/attendance"],
        ["Absent today", team.absent_today, "/app/workforce/attendance"],
        ["Late today", team.late_today, "/app/workforce/attendance"],
        ["Leave requests to answer", team.pending_leave_requests, "/app/workforce/leave"],
        ["People still to be paid", team.unpaid_payroll_entries, "/app/workforce/payroll"],
        ["Contracts ending within 30 days", team.contract_expiring_soon, "/app/workforce/employees"],
      ]
    : [];

  return (
    <Panel>
      <PanelHeader className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Team</h2>
        <Link href="/app/workforce" className="text-sm text-primary hover:underline">
          Open team
        </Link>
      </PanelHeader>
      <PanelBody>
        {team ? (
          <ul className="divide-y divide-border text-sm">
            {rows.map(([label, count, href]) => (
              <li key={label}>
                <Link href={href} className="flex min-h-10 items-center justify-between hover:text-primary">
                  {label}
                  <span className="font-semibold tabular-nums">{count}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">The team figures are not available just now.</p>
        )}
      </PanelBody>
    </Panel>
  );
}
