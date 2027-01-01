"use client";

import { FormSection } from "@/components/safety/form-section";
import { RoleAwareDisabledHint } from "@/components/safety/role-aware-disabled-hint";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/utils/format";
import { plainWords } from "@/lib/ux/labels";
import { isOwner } from "@/lib/auth/rbac";
import type { OrgBilling, PlanUsage, Role } from "@/types/domain";

export function BillingPanel({
  role,
  planUsageData,
  billingData,
  billingDegradedMessage,
  onSaveBilling,
  onStartCheckout,
  onOpenPortal,
}: {
  role?: Role;
  planUsageData?: PlanUsage;
  billingData?: OrgBilling;
  billingDegradedMessage?: string | null;
  onSaveBilling: (formData: FormData) => Promise<void>;
  onStartCheckout: () => Promise<void>;
  onOpenPortal: () => Promise<void>;
}) {
  return (
    <section id="settings-billing" className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <CardHeader><CardTitle>What you have used</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <FormSection
              title="This month"
            >
              {!planUsageData ? (
                <p className="text-sm text-muted-foreground">This could not be loaded.</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Plan: <span className="font-medium text-foreground">{plainWords(planUsageData.plan_code)}</span></p>
                  <p className="text-xs text-muted-foreground">Counted from {formatDate(planUsageData.period_start)}</p>
                  <div className="grid gap-2">
                    {Object.entries(planUsageData.metrics).map(([metric, value]) => (
                      <div key={metric} className="rounded-xl border border-border/70 bg-card p-4">
                        <p className="text-sm text-muted-foreground">{plainWords(metric)}</p>
                        <p className="mt-1 text-lg font-semibold">{value.used.toLocaleString()} of {value.limit.toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </FormSection>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Your plan</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {!isOwner(role) ? (
              <RoleAwareDisabledHint role={role} requiredRole="OWNER" />
            ) : billingData ? (
              <FormSection
                title="Payment details"
              >
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-xl border border-border/70 bg-card p-4">
                    <p className="text-xs text-muted-foreground">Paid through</p>
                    <p className="mt-2 text-sm font-semibold">{plainWords(billingData.provider)}</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card p-4">
                    <p className="text-xs text-muted-foreground">Subscription</p>
                    <p className="mt-2 text-sm font-semibold">{billingData.subscription_status ? plainWords(billingData.subscription_status) : "Free"}</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card p-4">
                    <p className="text-xs text-muted-foreground">Price code</p>
                    <p className="mt-2 text-sm font-semibold">{billingData.active_price_id ?? "None"}</p>
                  </div>
                </div>
                <form
                  className="grid gap-3 md:grid-cols-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    await onSaveBilling(new FormData(event.currentTarget as HTMLFormElement));
                  }}
                >
                  <Input name="billing_email" defaultValue={billingData.billing_email || ""} aria-label="Email for invoices" placeholder="Email for invoices" />
                  <Input name="plan_label" defaultValue={billingData.plan_label} aria-label="Plan" placeholder="Plan" />
                  <Input aria-label="Notes for invoices" name="billing_notes" defaultValue={billingData.billing_notes || ""} placeholder="Notes for invoices" />
                  <label className="flex items-center gap-2 text-sm">
                    <input name="invoice_enabled" type="checkbox" defaultChecked={billingData.invoice_enabled} />
                    Send me invoices
                  </label>
                  <Button type="submit" className="md:col-span-2">Save</Button>
                </form>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => void onStartCheckout()}>
                    Choose a paid plan
                  </Button>
                  <Button variant="outline" onClick={() => void onOpenPortal()}>
                    See my invoices
                  </Button>
                </div>
              </FormSection>
            ) : (
              <div className="space-y-3">
                {billingDegradedMessage ? (
                  <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                    <p className="text-sm font-medium">The plan cannot be shown</p>
                    <p className="mt-1 text-xs text-muted-foreground">{billingDegradedMessage}</p>
                  </div>
                ) : null}
                <RoleAwareDisabledHint role={role} requiredRole="OWNER" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
