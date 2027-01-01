"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { canEdit } from "@/lib/auth/rbac";
import type { Location, OrgSettings, Role } from "@/types/domain";

const currencies = Intl.supportedValuesOf("currency");
const timezones = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((name) => name !== "UTC")];
const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60";

function withCurrent(values: string[], current: string) {
  return values.includes(current) ? values : [current, ...values];
}

function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <label className="space-y-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {help ? <span className="block text-xs text-muted-foreground">{help}</span> : null}
    </label>
  );
}

export function GeneralPanel({
  role,
  settingsData,
  onSaveSettings,
  locationName,
  setLocationName,
  locationCode,
  setLocationCode,
  onCreateLocation,
  createLocationPending,
  locations,
  onArchiveLocation,
  onActivateLocation,
}: {
  role?: Role;
  settingsData?: OrgSettings;
  onSaveSettings: (formData: FormData) => Promise<void>;
  locationName: string;
  setLocationName: (value: string) => void;
  locationCode: string;
  setLocationCode: (value: string) => void;
  onCreateLocation: () => Promise<void>;
  createLocationPending: boolean;
  locations: Location[];
  onArchiveLocation: (id: string) => Promise<void>;
  onActivateLocation: (id: string) => Promise<void>;
}) {
  return (
    <section id="settings-general" className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Money and time</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {settingsData ? (
            <form
              className="grid gap-3 md:grid-cols-3"
              onSubmit={async (event) => {
                event.preventDefault();
                await onSaveSettings(new FormData(event.currentTarget as HTMLFormElement));
              }}
            >
              <Field label="Currency" help="Changes how amounts are shown. It does not convert amounts already entered.">
                <select name="currency" className={selectClass} defaultValue={settingsData.currency} disabled={!canEdit(role)}>
                  {withCurrent(currencies, settingsData.currency).map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </select>
              </Field>
              <Field label="Time zone" help="Decides when a new day and a new month start.">
                <select name="timezone" className={selectClass} defaultValue={settingsData.timezone} disabled={!canEdit(role)}>
                  {withCurrent(timezones, settingsData.timezone).map((name) => (
                    <option key={name} value={name}>{name.replaceAll("_", " ")}</option>
                  ))}
                </select>
              </Field>
              <Field label="Starting cash" help="Cash you had before the first transaction in this app.">
                <Input name="starting_cash" defaultValue={settingsData.starting_cash} disabled={!canEdit(role)} />
              </Field>
              <Field label="Warn me when cash lasts less than (days)">
                <Input name="runway_alert_threshold_days" type="number" defaultValue={settingsData.runway_alert_threshold_days} disabled={!canEdit(role)} />
              </Field>
              <Field label="Warn when one supplier takes this % of spending">
                <Input name="vendor_concentration_threshold_pct" defaultValue={settingsData.vendor_concentration_threshold_pct} disabled={!canEdit(role)} />
              </Field>
              <Field label="Warn when a budget is exceeded by %">
                <Input name="budget_variance_alert_threshold_pct" defaultValue={settingsData.budget_variance_alert_threshold_pct} disabled={!canEdit(role)} />
              </Field>
              <Field label="Warn when unsorted costs are this many times normal" help="1.4 means 40% above normal.">
                <Input name="misc_growth_multiplier" defaultValue={settingsData.misc_growth_multiplier} disabled={!canEdit(role)} />
              </Field>
              <Field label="Warn when a cost is this many times normal" help="1.5 means 50% above normal.">
                <Input name="anomaly_spike_multiplier" defaultValue={settingsData.anomaly_spike_multiplier} disabled={!canEdit(role)} />
              </Field>
              {canEdit(role) ? <Button type="submit" className="self-end">Save</Button> : <p className="text-sm text-muted-foreground">Only an owner or editor can change this.</p>}
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">These settings could not be loaded.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Locations</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Do you work from more than one place? Add each one to see its money, stock and reports apart.
          </p>
          {canEdit(role) ? (
            <form
              className="grid gap-2 md:grid-cols-[1fr_180px_auto]"
              onSubmit={async (event) => {
                event.preventDefault();
                await onCreateLocation();
              }}
            >
              <Input aria-label="Location name"
                placeholder="Location name"
                value={locationName}
                onChange={(event) => setLocationName(event.target.value)}
                required
              />
              <Input aria-label="Code"
                placeholder="Code (optional)"
                value={locationCode}
                onChange={(event) => setLocationCode(event.target.value)}
              />
              <Button type="submit" disabled={createLocationPending || locationName.trim().length === 0}>
                Add location
              </Button>
            </form>
          ) : null}
          {locations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No locations yet.</p>
          ) : (
            <div className="space-y-2">
              {locations.map((location) => (
                <div key={location.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card p-3">
                  <div>
                    <p className="font-medium">
                      {location.name}
                      {location.code ? ` (${location.code})` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {location.is_active ? "In use" : "Switched off"}
                    </p>
                  </div>
                  {canEdit(role) ? (
                    <div className="flex gap-2">
                      {location.is_active ? (
                        <Button size="sm" variant="outline" onClick={() => void onArchiveLocation(location.id)}>
                          Switch off
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => void onActivateLocation(location.id)}>
                          Switch on
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

