"use client";

import { FormSection } from "@/components/safety/form-section";
import { RoleAwareDisabledHint } from "@/components/safety/role-aware-disabled-hint";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { isOwner } from "@/lib/auth/rbac";
import type { AuthSession, Role, OrgSettings } from "@/types/domain";

const browsers: Array<[RegExp, string]> = [[/Edg\//, "Edge"], [/Firefox\//, "Firefox"], [/Chrome\//, "Chrome"], [/Safari\//, "Safari"]];
const systems: Array<[RegExp, string]> = [[/iPhone|iPad/, "iPhone or iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS/, "Mac"], [/Linux/, "Linux"]];

/** "Chrome on Windows" in place of the long text a browser sends. */
function deviceName(agent?: string | null) {
  const browser = browsers.find(([pattern]) => pattern.test(agent ?? ""))?.[1];
  const system = systems.find(([pattern]) => pattern.test(agent ?? ""))?.[1];
  return [browser, system].filter(Boolean).join(" on ") || "Unknown device";
}

function formatTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function SecurityPanel({
  role,
  settingsData,
  onSaveOwnerPolicy,
  reauthPassword,
  setReauthPassword,
  reauthMfaCode,
  setReauthMfaCode,
  reauthToken,
  reauthExpiresAt,
  onAuthorize,
  onClearReauth,
  mfaEnabled,
  recoveryCodesRemaining,
  mfaPassword,
  setMfaPassword,
  mfaCode,
  setMfaCode,
  setupSecret,
  setupUri,
  recoveryCodes,
  onGenerateMfaSecret,
  onEnableMfa,
  onDisableMfa,
  onRegenerateRecoveryCodes,
  sessions,
  onRevokeOtherSessions,
  onRevokeSession,
}: {
  role?: Role;
  settingsData?: OrgSettings;
  onSaveOwnerPolicy: (formData: FormData) => Promise<void>;
  reauthPassword: string;
  setReauthPassword: (value: string) => void;
  reauthMfaCode: string;
  setReauthMfaCode: (value: string) => void;
  reauthToken: string | null;
  reauthExpiresAt: string | null;
  onAuthorize: () => Promise<void>;
  onClearReauth: () => void;
  mfaEnabled: boolean;
  recoveryCodesRemaining?: number;
  mfaPassword: string;
  setMfaPassword: (value: string) => void;
  mfaCode: string;
  setMfaCode: (value: string) => void;
  setupSecret: string;
  setupUri: string;
  recoveryCodes: string[];
  onGenerateMfaSecret: () => Promise<void>;
  onEnableMfa: () => Promise<void>;
  onDisableMfa: () => Promise<void>;
  onRegenerateRecoveryCodes: () => Promise<void>;
  sessions: AuthSession[];
  onRevokeOtherSessions: () => Promise<void>;
  onRevokeSession: (id: string) => Promise<void>;
}) {
  const [showAllDevices, setShowAllDevices] = useState(false);
  return (
    <section id="settings-security" className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Security rules for owners</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!isOwner(role) ? (
              <RoleAwareDisabledHint role={role} requiredRole="OWNER" />
            ) : settingsData ? (
              <FormSection
                title="These rules count for every owner"
              >
                <form
                  className="grid gap-3 md:grid-cols-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    await onSaveOwnerPolicy(new FormData(event.currentTarget as HTMLFormElement));
                  }}
                >
                  <label className="flex items-center gap-2 text-sm md:col-span-3">
                    <input name="owner_mfa_required" type="checkbox" defaultChecked={settingsData.owner_mfa_required} />
                    Owners must use two-step sign-in
                  </label>
                  <Labeled label="Sign owners out after (minutes)"><Input
                    name="owner_session_max_minutes"
                    type="number"
                    min={5}
                    max={1440}
                    defaultValue={settingsData.owner_session_max_minutes}
                  /></Labeled>
                  <Labeled label="Ask for the password again after (minutes)"><Input
                    name="sensitive_action_reauth_minutes"
                    type="number"
                    min={5}
                    max={1440}
                    defaultValue={settingsData.sensitive_action_reauth_minutes}
                  /></Labeled>
                  <Button type="submit" className="self-end">Save rules</Button>
                </form>
              </FormSection>
            ) : (
              <RoleAwareDisabledHint role={role} requiredRole="OWNER" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Confirm your password</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <FormSection title="" description="Needed before important changes, such as the security rules or deleting data.">
              <Input aria-label="Your password"
                placeholder="Your password"
                type="password"
                value={reauthPassword}
                onChange={(event) => setReauthPassword(event.target.value)}
              />
              <Input aria-label="Code from your app (if you use two-step sign-in)"
                placeholder="Code from your app (if you use two-step sign-in)"
                value={reauthMfaCode}
                onChange={(event) => setReauthMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
              />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void onAuthorize()}>
                  Confirm
                </Button>
                <Button variant="ghost" onClick={onClearReauth}>
                  Clear
                </Button>
              </div>
              {reauthToken ? (
                <p className="text-xs text-muted-foreground">
                  Confirmed{reauthExpiresAt ? ` until ${formatTime(reauthExpiresAt)}` : ""}.
                </p>
              ) : null}
            </FormSection>
          </CardContent>
        </Card>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Two-step sign-in</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{mfaEnabled ? "On." : "Off."}</span> With it on, signing in also needs a code from your phone.
            </p>
            {mfaEnabled ? (
              <p className="text-xs text-muted-foreground">Backup codes left: {recoveryCodesRemaining ?? 0}</p>
            ) : null}
            {!mfaEnabled ? (
              <>
                <Input aria-label="Your password"
                  placeholder="Your password"
                  type="password"
                  minLength={8}
                  autoComplete="current-password"
                  value={mfaPassword}
                  onChange={(event) => setMfaPassword(event.target.value)}
                />
                <Button variant="outline" onClick={() => void onGenerateMfaSecret()}>
                  Set it up
                </Button>
                {setupSecret ? (
                  <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                    <p className="text-xs text-muted-foreground">Enter this key in your authenticator app, such as Google Authenticator:</p>
                    <p className="font-mono text-sm break-all">{setupSecret}</p>
                    <p className="text-xs text-muted-foreground break-all">Or open this link on your phone: {setupUri}</p>
                    <Input aria-label="6-digit code"
                      placeholder="6-digit code"
                      value={mfaCode}
                      onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      inputMode="numeric"
                    />
                    <Button onClick={() => void onEnableMfa()}>
                      Switch it on
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <Input aria-label="Your password"
                  placeholder="Your password"
                  type="password"
                  minLength={8}
                  autoComplete="current-password"
                  value={mfaPassword}
                  onChange={(event) => setMfaPassword(event.target.value)}
                />
                <Input aria-label="6-digit code from your app"
                  placeholder="6-digit code from your app"
                  value={mfaCode}
                  onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                />
                <Button variant="outline" onClick={() => void onDisableMfa()}>
                  Switch it off
                </Button>
                <Button variant="outline" onClick={() => void onRegenerateRecoveryCodes()}>
                  Make new backup codes
                </Button>
              </>
            )}
            {recoveryCodes.length > 0 ? (
              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                <p className="text-xs text-muted-foreground">Keep these backup codes in a safe place. You can sign in with them if you lose your phone. Each one works once.</p>
                <div className="grid gap-1 md:grid-cols-2">
                  {recoveryCodes.map((code) => (
                    <code key={code} className="rounded bg-muted px-2 py-1 text-xs">{code}</code>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Where you are signed in</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Button variant="outline" onClick={() => void onRevokeOtherSessions()}>
              Sign out everywhere else
            </Button>
            <div className="space-y-2">
              {(showAllDevices ? sessions : sessions.slice(0, 5)).map((session) => (
                <div key={session.id} className="rounded-xl border border-border/70 bg-card p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">{deviceName(session.user_agent)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Last used {formatTime(session.last_used_at || session.created_at)}{session.ip_address ? `, from ${session.ip_address}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {session.is_current ? <Badge className="whitespace-nowrap">This device</Badge> : null}
                      {!session.is_current ? (
                        <Button size="sm" variant="outline" onClick={() => void onRevokeSession(session.id)}>
                          Sign out
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
              {!showAllDevices && sessions.length > 5 ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAllDevices(true)}>
                  Show all {sessions.length}
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
