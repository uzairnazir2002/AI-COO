"use client";

import Link from "next/link";
import { Check } from "lucide-react";

import { DetailDrawer } from "@/components/drawers/detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { alertFacts, alertPlace } from "@/features/alerts/alert-facts";
import { useAlertHistory } from "@/features/alerts/hooks";
import { alertKindLabel, alertStatusLabel, plainWords, severityLabel } from "@/lib/ux/labels";
import type { Alert } from "@/types/domain";

const historyText: Record<string, string> = {
  "alert.assign": "Given to someone",
  "alert.acknowledge": "Marked as seen",
  "alert.dismiss": "Dismissed",
};

export function AlertDrawer({
  alert,
  editable,
  busy,
  members,
  onClose,
  onAssign,
  onSeen,
  onDismiss,
}: {
  alert: Alert;
  editable: boolean;
  busy: boolean;
  members: Array<{ user_id: string; email: string }>;
  onClose: () => void;
  onAssign: (memberId: string | null) => void;
  onSeen: () => void;
  onDismiss: () => void;
}) {
  const history = useAlertHistory(alert.id).data?.items ?? [];
  const facts = alertFacts(alert);
  const place = alertPlace(alert);
  const email = (id: string | null) => (id ? members.find((member) => member.user_id === id)?.email ?? "A former member" : "AI COO");

  return (
    <DetailDrawer open title={alert.title} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Badge variant={alert.severity === "HIGH" ? "destructive" : "secondary"}>{severityLabel(alert.severity)}</Badge>
          <Badge variant="secondary">{alertKindLabel(alert.kind)}</Badge>
          {alert.status === "OPEN" ? null : <Badge variant="secondary">{alertStatusLabel(alert.status)}</Badge>}
        </div>
        <p className="leading-6">{alert.description}</p>

        {facts.length > 0 ? (
          <dl className="divide-y divide-border rounded-xl border border-border text-sm">
            {facts.map((fact) => (
              <div key={fact.label} className="flex justify-between gap-3 px-3 py-2.5">
                <dt className="text-muted-foreground">{fact.label}</dt>
                <dd className="font-medium tabular-nums">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={place.href}>{place.label}</Link>
          </Button>
          {editable && alert.status === "OPEN" ? (
            <>
              <Button variant="outline" disabled={busy || Boolean(alert.acknowledged_at)} onClick={onSeen}>
                {alert.acknowledged_at ? <Check className="mr-2 h-4 w-4" /> : null}
                {alert.acknowledged_at ? "Seen" : "Mark as seen"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={onDismiss}>
                Dismiss
              </Button>
            </>
          ) : null}
        </div>

        {editable && alert.status === "OPEN" && members.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Who takes care of it?</p>
            <Select
              disabled={busy}
              value={alert.assigned_to_user_id || "NOBODY"}
              onValueChange={(value) => onAssign(value === "NOBODY" ? null : value)}
            >
              <SelectTrigger aria-label="Who takes care of it?">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NOBODY">Nobody yet</SelectItem>
                {members.map((member) => (
                  <SelectItem key={member.user_id} value={member.user_id}>
                    {member.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {editable ? null : <p className="text-sm text-muted-foreground">You can look at alerts. An owner or editor can close them.</p>}

        {history.length > 0 ? (
          <div className="space-y-1.5 border-t border-border pt-4 text-sm">
            <p className="font-medium">What was done</p>
            {history.map((item) => (
              <p key={item.id} className="text-muted-foreground">
                {historyText[item.action] ?? plainWords(item.action.replace("alert.", ""))} by {email(item.actor_user_id)},{" "}
                {new Date(item.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </DetailDrawer>
  );
}
