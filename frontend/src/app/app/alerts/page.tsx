"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronRight } from "lucide-react";

import { EmptyState } from "@/components/common/empty-state";
import { SeverityMark } from "@/components/common/severity-mark";
import { useToast } from "@/components/common/use-toast";
import { PageHeader } from "@/components/layout/page-header";
import { Panel, PanelHeader } from "@/components/layout/panel";
import { TabNav } from "@/components/layout/tab-nav";
import { ErrorState } from "@/components/common/error-state";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDrawer } from "@/features/alerts/alert-drawer";
import { useAcknowledgeAlert, useAlerts, useAssignAlert, useDismissAlert } from "@/features/alerts/hooks";
import { useOrgMembers } from "@/features/settings/hooks";
import { canEdit } from "@/lib/auth/rbac";
import { alertKindLabel } from "@/lib/ux/labels";
import { useAppStore } from "@/store/appStore";
import type { Alert } from "@/types/domain";

type Status = "open" | "dismissed" | "resolved";

const kinds: Alert["kind"][] = ["RUNWAY", "ANOMALY", "PROFIT_LEAK", "INVENTORY", "WORKFORCE"];
const emptyText: Record<Status, { title: string; description: string }> = {
  open: {
    title: "Nothing needs you right now",
    description: "Problems with cash, spending, stock or your team will show up here as your data comes in.",
  },
  dismissed: { title: "No dismissed alerts", description: "Alerts you dismiss are kept here." },
  resolved: { title: "No solved alerts yet", description: "An alert moves here by itself when its problem is gone." },
};

export default function AlertsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const role = useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId)?.role);

  // The address holds the choices, so a link opens the same view and "back" closes the side panel.
  const statusParam = searchParams.get("status");
  const status: Status = statusParam === "dismissed" || statusParam === "resolved" ? statusParam : "open";
  const kind = searchParams.get("kind") ?? "ALL";
  const activeId = searchParams.get("alert");

  const alerts = useAlerts(status);
  const members = useOrgMembers().data ?? [];
  const dismiss = useDismissAlert();
  const assign = useAssignAlert();
  const acknowledge = useAcknowledgeAlert();

  const items = (alerts.data?.items ?? []).filter((alert) => kind === "ALL" || alert.kind === kind);
  const active = alerts.data?.items.find((alert) => alert.id === activeId);
  const urgent = items.filter((alert) => alert.severity === "HIGH");
  const other = items.filter((alert) => alert.severity !== "HIGH");

  function show(changes: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  async function run(action: Promise<unknown>, done: string, after?: () => void) {
    try {
      await action;
      after?.();
      toast({ title: done, variant: "success" });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "That did not work. Please try again.", variant: "danger" });
    }
  }

  function group(title: string, rows: Alert[]) {
    if (rows.length === 0) return null;
    return (
      <Panel>
        <PanelHeader>
          <h2 className="text-base font-semibold">
            {title} <span className="font-normal text-muted-foreground">({rows.length})</span>
          </h2>
        </PanelHeader>
        <ul className="divide-y divide-border">
          {rows.map((alert) => {
            const owner = members.find((member) => member.user_id === alert.assigned_to_user_id)?.email;
            return (
              <li key={alert.id}>
                <button
                  type="button"
                  data-testid="alert-row"
                  onClick={() => show({ alert: alert.id })}
                  className="flex w-full items-start gap-3 px-5 py-4 text-left hover:bg-muted/50"
                >
                  {alert.status === "OPEN" ? (
                    <SeverityMark severity={alert.severity} className="mt-0.5" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{alert.title}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{alert.description}</span>
                    {owner ? <span className="mt-1 block text-xs text-muted-foreground">With {owner}</span> : null}
                  </span>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Alerts"
        description="Problems found in your data. Each one updates by itself and closes when it is solved."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabNav
          active={status}
          onChange={(value) => show({ status: value === "open" ? null : value, alert: null })}
          items={[
            { id: "open", label: "Open" },
            { id: "resolved", label: "Solved" },
            { id: "dismissed", label: "Dismissed" },
          ]}
        />
        <div className="w-full sm:w-52">
          <Select value={kind} onValueChange={(value) => show({ kind: value === "ALL" ? null : value })}>
            <SelectTrigger aria-label="Kind of alert">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All kinds</SelectItem>
              {kinds.map((value) => (
                <SelectItem key={value} value={value}>
                  {alertKindLabel(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {alerts.isLoading ? <SkeletonPanel rows={4} /> : null}
      {alerts.error ? <ErrorState title="The alerts could not be loaded" onRetry={() => void alerts.refetch()} /> : null}
      {alerts.data && items.length === 0 ? <EmptyState {...emptyText[status]} /> : null}

      {status === "open" ? (
        <>
          {group("Urgent", urgent)}
          {group("Less urgent", other)}
        </>
      ) : (
        group(status === "resolved" ? "Solved" : "Dismissed", items)
      )}

      {active ? (
        <AlertDrawer
          alert={active}
          editable={canEdit(role)}
          busy={dismiss.isPending || assign.isPending || acknowledge.isPending}
          members={members}
          onClose={() => show({ alert: null })}
          onAssign={(memberId) =>
            void run(
              assign.mutateAsync({ id: active.id, assigneeUserId: memberId }),
              memberId ? "Saved who takes care of it" : "Nobody takes care of it now",
            )
          }
          onSeen={() => void run(acknowledge.mutateAsync(active.id), "Marked as seen")}
          onDismiss={() => void run(dismiss.mutateAsync(active.id), "Alert dismissed", () => show({ alert: null }))}
        />
      ) : null}
    </div>
  );
}
