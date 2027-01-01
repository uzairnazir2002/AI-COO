"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AiAction } from "@/lib/api/schemas";
import { formatMoney } from "@/lib/utils/format";

/** A change the assistant suggests. Nothing happens until someone with the right role approves it here. */
export function SuggestedAction({
  action,
  canAct,
  pending,
  onDecide,
}: {
  action: AiAction;
  canAct: boolean;
  pending: boolean;
  onDecide: (approve: boolean) => void;
}) {
  const waiting = action.status === "PENDING";
  return (
    <div className="mt-3 rounded-xl border border-border bg-card p-3" data-testid="ai-suggested-action">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">{action.title}</p>
        {waiting ? null : (
          <Badge variant={action.status === "APPROVED" ? "success" : "secondary"}>
            {action.status === "APPROVED" ? "Approved and done" : "Rejected"}
          </Badge>
        )}
      </div>
      {action.reason ? <p className="mt-1 text-muted-foreground">{action.reason}</p> : null}
      <dl className="mt-2 space-y-1">
        {action.details.map((detail) => (
          <div key={detail.label} className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{detail.label}</dt>
            <dd className="text-right">{detail.kind === "money" ? formatMoney(detail.value) : detail.value}</dd>
          </div>
        ))}
      </dl>
      {waiting && canAct ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={pending} onClick={() => onDecide(true)}>
            Approve
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => onDecide(false)}>
            Reject
          </Button>
          <span className="text-xs text-muted-foreground">Nothing changes until you approve.</span>
        </div>
      ) : null}
      {waiting && !canAct ? (
        <p className="mt-2 text-xs text-muted-foreground">Waiting for an owner or editor to approve.</p>
      ) : null}
    </div>
  );
}
