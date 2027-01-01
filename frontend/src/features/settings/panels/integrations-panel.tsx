"use client";

import { FormSection } from "@/components/safety/form-section";
import { RoleAwareDisabledHint } from "@/components/safety/role-aware-disabled-hint";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/utils/format";
import { plainWords } from "@/lib/ux/labels";
import { useCanSeeSystem } from "@/lib/ux/experience";
import { canEdit } from "@/lib/auth/rbac";
import type { BankConnection, PaymentConnection, PaymentReconciliation, Role } from "@/types/domain";

type BankAction = { type: "sync" | "revoke"; id: string } | null;

export function IntegrationsPanel({
  role,
  plaidDegradedMessage,
  isPlaidOpening,
  plaidLinkTokenPending,
  plaidExchangePending,
  onOpenPlaidLink,
  plaidPublicToken,
  setPlaidPublicToken,
  plaidInstitutionName,
  setPlaidInstitutionName,
  onManualPlaidExchange,
  bankConnectionsLoading,
  bankConnectionsError,
  bankConnections,
  syncBankConnectionPending,
  deleteBankConnectionPending,
  bankAction,
  onSyncConnection,
  onRevokeConnection,
  stripeProviderAccountId,
  setStripeProviderAccountId,
  stripeAccountLabel,
  setStripeAccountLabel,
  stripeConnectPending,
  onConnectStripe,
  paymentConnectionsLoading,
  paymentConnectionsError,
  paymentConnections,
  reconFrom,
  setReconFrom,
  reconTo,
  setReconTo,
  paymentReconciliationFetching,
  paymentReconciliationLoading,
  paymentReconciliationErrorStatus,
  paymentReconciliationError,
  paymentReconciliationData,
  onRefreshReconciliation,
}: {
  role?: Role;
  plaidDegradedMessage?: string | null;
  isPlaidOpening: boolean;
  plaidLinkTokenPending: boolean;
  plaidExchangePending: boolean;
  onOpenPlaidLink: () => Promise<void>;
  plaidPublicToken: string;
  setPlaidPublicToken: (value: string) => void;
  plaidInstitutionName: string;
  setPlaidInstitutionName: (value: string) => void;
  onManualPlaidExchange: () => Promise<void>;
  bankConnectionsLoading: boolean;
  bankConnectionsError: string | null;
  bankConnections: BankConnection[];
  syncBankConnectionPending: boolean;
  deleteBankConnectionPending: boolean;
  bankAction: BankAction;
  onSyncConnection: (id: string) => Promise<void>;
  onRevokeConnection: (id: string) => Promise<void>;
  stripeProviderAccountId: string;
  setStripeProviderAccountId: (value: string) => void;
  stripeAccountLabel: string;
  setStripeAccountLabel: (value: string) => void;
  stripeConnectPending: boolean;
  onConnectStripe: () => Promise<void>;
  paymentConnectionsLoading: boolean;
  paymentConnectionsError: string | null;
  paymentConnections: PaymentConnection[];
  reconFrom: string;
  setReconFrom: (value: string) => void;
  reconTo: string;
  setReconTo: (value: string) => void;
  paymentReconciliationFetching: boolean;
  paymentReconciliationLoading: boolean;
  paymentReconciliationErrorStatus?: number | null;
  paymentReconciliationError: string | null;
  paymentReconciliationData?: PaymentReconciliation;
  onRefreshReconciliation: () => Promise<void>;
}) {
  const showTestTools = useCanSeeSystem();
  const plaidDegraded = Boolean(plaidDegradedMessage?.trim());
  const normalizedReconError = (paymentReconciliationError || "").toLowerCase();
  const reconciliationErrorLabel = (() => {
    if (!paymentReconciliationError) return null;
    if (normalizedReconError.includes("date_from must be <=")) {
      return "The first date must be before the last date.";
    }
    if (paymentReconciliationErrorStatus === 401) {
      return "Please sign in again to see this.";
    }
    if (paymentReconciliationErrorStatus === 403) {
      return "You are not allowed to see this.";
    }
    if (paymentReconciliationErrorStatus === 0) {
      return "No connection to the app. Check your internet and try again.";
    }
    if ((paymentReconciliationErrorStatus || 0) >= 500) {
      return "This cannot be shown right now. Please try again in a moment.";
    }
    return paymentReconciliationError;
  })();
  const hasStripeConnections = paymentConnections.length > 0;
  const processorCount = paymentReconciliationData?.processor.entry_count ?? null;
  const txCount = paymentReconciliationData?.transactions.entry_count ?? null;
  const showStripeNoIngestionHint = Boolean(paymentReconciliationData) && processorCount === 0 && hasStripeConnections;
  return (
    <section id="settings-integrations" className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Bank</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {!canEdit(role) ? (
            <RoleAwareDisabledHint role={role} requiredRole="EDITOR" />
          ) : (
            <FormSection
              title=""
              description="Connect your bank and its payments appear under Money by themselves."
            >
              {plaidDegraded ? (
                <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                  <p className="text-sm font-medium">You cannot connect a bank yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {plaidDegradedMessage}
                  </p>
                </div>
              ) : null}
              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
                <p className="text-sm font-medium">Connect a bank account</p>
                <p className="text-xs text-muted-foreground">
                  You sign in at your bank through Plaid, a service for this. We never see your bank password.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="default"
                    disabled={plaidDegraded || isPlaidOpening || plaidLinkTokenPending || plaidExchangePending}
                    onClick={() => void onOpenPlaidLink()}
                  >
                    {isPlaidOpening ? "Opening..." : "Connect a bank"}
                  </Button>
                </div>
                {showTestTools ? <details className="rounded-xl border border-border p-3">
                  <summary className="cursor-pointer text-xs text-muted-foreground">For testers: connect with a token</summary>
                  <div className="mt-3 grid gap-2 md:grid-cols-2">
                    <Input aria-label="Public token"
                      placeholder="Public token"
                      value={plaidPublicToken}
                      onChange={(event) => setPlaidPublicToken(event.target.value)}
                      disabled={plaidDegraded}
                    />
                    <Input aria-label="Bank name"
                      placeholder="Bank name (optional)"
                      value={plaidInstitutionName}
                      onChange={(event) => setPlaidInstitutionName(event.target.value)}
                      disabled={plaidDegraded}
                    />
                  </div>
                  <Button
                    className="mt-2"
                    variant="outline"
                    disabled={plaidDegraded || !plaidPublicToken.trim() || plaidExchangePending}
                    onClick={() => void onManualPlaidExchange()}
                  >
                    {plaidExchangePending ? "Connecting..." : "Connect with this token"}
                  </Button>
                </details> : null}
              </div>

              <div className="space-y-2">
                {bankConnectionsLoading ? (
                  <p className="text-sm text-muted-foreground">Loading...</p>
                ) : null}
                {bankConnectionsError ? (
                  <p className="text-sm text-danger">Your banks could not be loaded: {bankConnectionsError}</p>
                ) : null}
                {bankConnections.map((connection) => (
                  <div key={connection.id} className="rounded-xl border border-border/70 bg-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">{connection.institution_name || "Bank"}</p>
                        <p className="text-xs text-muted-foreground">
                          {connection.status === "ACTIVE" ? "Connected" : plainWords(connection.status)}, {connection.accounts.length} {connection.accounts.length === 1 ? "account" : "accounts"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={syncBankConnectionPending || deleteBankConnectionPending || connection.status !== "ACTIVE"}
                          onClick={() => void onSyncConnection(connection.id)}
                        >
                          {syncBankConnectionPending && bankAction?.type === "sync" && bankAction.id === connection.id
                            ? "Updating..."
                            : "Update now"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={deleteBankConnectionPending || syncBankConnectionPending}
                          onClick={() => void onRevokeConnection(connection.id)}
                        >
                          {deleteBankConnectionPending && bankAction?.type === "revoke" && bankAction.id === connection.id
                            ? "Disconnecting..."
                            : "Disconnect"}
                        </Button>
                      </div>
                    </div>
                    {connection.accounts.length ? (
                      <div className="mt-3 grid gap-2 md:grid-cols-2">
                        {connection.accounts.map((account) => (
                          <div key={account.id} className="rounded border border-border/60 bg-background px-3 py-2">
                            <p className="text-sm font-medium">{account.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {plainWords(account.account_type || "account")} {account.mask ? `ending in ${account.mask}` : ""}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
                {bankConnections.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No bank connected yet.</p>
                ) : null}
              </div>
            </FormSection>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Card payments (Stripe)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {!canEdit(role) ? (
            <RoleAwareDisabledHint role={role} requiredRole="EDITOR" />
          ) : (
            <FormSection
              title=""
              description="Do customers pay you through Stripe? Connect it to check that every payment is under Money."
            >
              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
                <p className="text-sm font-medium">Your Stripe account</p>
                <p className="text-xs text-muted-foreground">
                  You find the account ID in Stripe under Settings. Leave it empty to use the main account.
                </p>
                <div className="grid gap-2 md:grid-cols-2">
                  <Input aria-label="Account ID, for example acct_123"
                    placeholder="Account ID, for example acct_123"
                    value={stripeProviderAccountId}
                    onChange={(event) => setStripeProviderAccountId(event.target.value)}
                  />
                  <Input aria-label="Name"
                    placeholder="Name (optional)"
                    value={stripeAccountLabel}
                    onChange={(event) => setStripeAccountLabel(event.target.value)}
                  />
                </div>
                <Button data-testid="stripe-connect-submit" disabled={stripeConnectPending} onClick={() => void onConnectStripe()}>
                  {stripeConnectPending ? "Saving..." : "Connect Stripe"}
                </Button>
              </div>
            </FormSection>
          )}

          <div className="space-y-2">
            {paymentConnectionsLoading ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : null}
            {paymentConnectionsError ? (
              <p className="text-sm text-danger">Stripe could not be loaded: {paymentConnectionsError}</p>
            ) : null}
            {paymentConnections.map((connection) => (
              <div key={connection.id} className="rounded-xl border border-border/70 bg-card p-4">
                <p className="text-sm font-medium">{(connection.metadata_json.account_label as string) || "Stripe"}</p>
                <p className="text-xs text-muted-foreground">
                  {connection.status === "ACTIVE" ? "Connected" : plainWords(connection.status)}, {connection.provider_account_id || "main account"}
                </p>
              </div>
            ))}
            {paymentConnections.length === 0 ? (
              <div className="rounded-xl border border-border/70 bg-card p-4">
                <p className="text-sm font-medium">Stripe is not connected</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Connect it above to compare its payments with your own list.
                </p>
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3" data-testid="stripe-reconciliation-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">Does Stripe match your money list?</p>
              <Button variant="outline" size="sm" disabled={paymentReconciliationFetching} onClick={() => void onRefreshReconciliation()}>
                {paymentReconciliationFetching ? "Checking..." : "Check again"}
              </Button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <Input aria-label="From date" type="date" value={reconFrom} onChange={(event) => setReconFrom(event.target.value)} />
              <Input aria-label="To date" type="date" value={reconTo} onChange={(event) => setReconTo(event.target.value)} />
            </div>
            {paymentReconciliationLoading ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : null}
            {reconciliationErrorLabel ? (
              <p className="text-sm text-danger">The check failed: {reconciliationErrorLabel}</p>
            ) : null}
            {!hasStripeConnections ? (
              <p className="text-sm text-muted-foreground">
                The Stripe side stays at zero until Stripe is connected.
              </p>
            ) : null}
            {showStripeNoIngestionHint ? (
              <div className="rounded-xl border border-warning/30 bg-warning/5 p-3">
                <p className="text-sm font-medium">No Stripe payments in these dates</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Stripe may not have sent them yet, or there were none.
                  {txCount === 0 ? " Your money list has none either." : null}
                </p>
              </div>
            ) : null}
            {paymentReconciliationData ? (
              <div className="grid gap-2 md:grid-cols-3 text-sm">
                <div className="rounded border border-border/60 bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">Stripe says</p>
                  <p className="font-medium">{formatMoney(paymentReconciliationData.processor.net)}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{paymentReconciliationData.processor.entry_count} payments</p>
                </div>
                <div className="rounded border border-border/60 bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">Your list says</p>
                  <p className="font-medium">{formatMoney(paymentReconciliationData.transactions.net)}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{paymentReconciliationData.transactions.entry_count} entries</p>
                </div>
                <div className="rounded border border-border/60 bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">Difference</p>
                  <p className="font-medium">{formatMoney(paymentReconciliationData.delta.absolute)}</p>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
