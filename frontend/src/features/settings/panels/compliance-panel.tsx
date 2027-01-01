"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { RoleAwareDisabledHint } from "@/components/safety/role-aware-disabled-hint";
import { formatDate } from "@/lib/utils/format";
import { plainWords } from "@/lib/ux/labels";
import type { Role } from "@/types/domain";

type DeletionItem = {
  status: string;
  delete_after: string;
  processed_at?: string | null;
};

export function CompliancePanel({
  role,
  accountDeleteReason,
  setAccountDeleteReason,
  requestAccountDeletionPending,
  onRequestAccountDeletion,
  latestAccountDeletion,
  orgDeleteReason,
  setOrgDeleteReason,
  confirmPhrase,
  setConfirmPhrase,
  requestOrgDeletionPending,
  onRequestOrgDeletion,
  latestOrgDeletion,
}: {
  role?: Role;
  accountDeleteReason: string;
  setAccountDeleteReason: (value: string) => void;
  requestAccountDeletionPending: boolean;
  onRequestAccountDeletion: () => Promise<void>;
  latestAccountDeletion?: DeletionItem;
  orgDeleteReason: string;
  setOrgDeleteReason: (value: string) => void;
  confirmPhrase: string;
  setConfirmPhrase: (value: string) => void;
  requestOrgDeletionPending: boolean;
  onRequestOrgDeletion: () => Promise<void>;
  latestOrgDeletion?: DeletionItem;
}) {
  const owner = role === "OWNER";

  return (
    <section id="settings-compliance" className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Delete data</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
            <p className="text-sm font-medium">Delete my account</p>
            <p className="text-xs text-muted-foreground">
              Your account is not deleted at once. You will see the date here after you ask.
            </p>
            <Input aria-label="Why?"
              placeholder="Why? (optional)"
              value={accountDeleteReason}
              onChange={(event) => setAccountDeleteReason(event.target.value)}
            />
            <Button
              variant="outline"
              disabled={requestAccountDeletionPending}
              onClick={() => void onRequestAccountDeletion()}
            >
              Delete my account
            </Button>
            {latestAccountDeletion ? (
              <div className="rounded-xl border border-border/60 bg-background p-3">
                <p className="text-xs text-muted-foreground">Your request</p>
                <div className="mt-2 flex items-center gap-2">
                  <Badge variant={latestAccountDeletion.status === "PROCESSED" ? "success" : "warning"}>
                    {plainWords(latestAccountDeletion.status)}
                  </Badge>
                  <p className="text-xs text-muted-foreground">
                    {latestAccountDeletion.processed_at ? `Done on ${formatDate(latestAccountDeletion.processed_at)}` : `Will be deleted after ${formatDate(latestAccountDeletion.delete_after)}`}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-danger/30 bg-danger/5 p-4 space-y-3">
            <p className="text-sm font-medium text-danger">Delete this business</p>
            <p className="text-xs text-muted-foreground">
              Deletes the business with all its money, team and reports, on the date shown after you ask. Type <code>DELETE</code> to confirm.
            </p>
            {!owner ? <RoleAwareDisabledHint role={role} requiredRole="OWNER" /> : null}
            <Input aria-label="Why?"
              placeholder="Why? (optional)"
              value={orgDeleteReason}
              onChange={(event) => setOrgDeleteReason(event.target.value)}
              disabled={!owner}
            />
            <Input aria-label="Confirmation"
              placeholder='Type "DELETE" to confirm'
              value={confirmPhrase}
              onChange={(event) => setConfirmPhrase(event.target.value)}
              disabled={!owner}
            />
            <Button
              variant="destructive"
              disabled={!owner || confirmPhrase !== "DELETE" || requestOrgDeletionPending}
              onClick={() => void onRequestOrgDeletion()}
            >
              Delete this business
            </Button>
            {owner && latestOrgDeletion ? (
              <div className="rounded-xl border border-danger/20 bg-background p-3">
                <p className="text-xs text-muted-foreground">Your request</p>
                <div className="mt-2 flex items-center gap-2">
                  <Badge variant={latestOrgDeletion.status === "PROCESSED" ? "success" : "warning"}>
                    {plainWords(latestOrgDeletion.status)}
                  </Badge>
                  <p className="text-xs text-muted-foreground">
                    {latestOrgDeletion.processed_at ? `Done on ${formatDate(latestOrgDeletion.processed_at)}` : `Will be deleted after ${formatDate(latestOrgDeletion.delete_after)}`}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

