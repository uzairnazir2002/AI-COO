"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight } from "lucide-react";

import { SeverityMark } from "@/components/common/severity-mark";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { alertImpactValue } from "@/lib/utils/chart";
import type { Alert } from "@/types/domain";

const order: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const shown = 4;

export function AttentionPanel({ alerts }: { alerts: Alert[] }) {
  const sorted = [...alerts].sort(
    (a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3) || alertImpactValue(b.meta) - alertImpactValue(a.meta),
  );

  return (
    <Panel>
      <PanelHeader className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Needs your attention</h2>
        {alerts.length > 0 ? (
          <Link href="/app/alerts" className="text-sm text-primary hover:underline">
            {alerts.length > shown ? `See all ${alerts.length}` : "Open alerts"}
          </Link>
        ) : null}
      </PanelHeader>
      {alerts.length === 0 ? (
        <PanelBody className="flex items-center gap-3 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
          Nothing needs you right now. Problems with cash, spending, stock or your team will show up here.
        </PanelBody>
      ) : (
        <ul className="divide-y divide-border">
          {sorted.slice(0, shown).map((alert) => (
            <li key={alert.id}>
              <Link href={`/app/alerts?alert=${alert.id}`} className="flex items-start gap-3 px-5 py-3.5 hover:bg-muted/50">
                <SeverityMark severity={alert.severity} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{alert.title}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{alert.description}</span>
                </span>
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
