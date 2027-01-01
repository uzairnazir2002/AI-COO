"use client";

import { useState } from "react";
import { LogOut, Monitor, Moon, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { roleLabel } from "@/lib/ux/labels";
import type { ExperienceTier } from "@/store/appStore";

const themes = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "Automatic", icon: Monitor },
];

export function ProfileMenu({
  email,
  role,
  experienceTier,
  onExperienceTierChange,
  onLogout,
}: {
  email?: string;
  role?: string;
  experienceTier: ExperienceTier;
  onExperienceTierChange: (value: ExperienceTier) => void;
  onLogout: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const { theme, setTheme } = useTheme();

  return (
    <Popover
      panelClassName="w-72 p-4"
      trigger={(props) => (
        <Button {...props} variant="ghost" size="icon" aria-label="Profile menu">
          <UserRound className="h-5 w-5" />
        </Button>
      )}
    >
      {() => (
        <div className="space-y-4">
          <div>
            <p className="truncate text-sm font-medium">{email || "Not signed in"}</p>
            {role ? <p className="text-xs text-muted-foreground">{roleLabel(role)}</p> : null}
          </div>

          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Colours</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
              {themes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={theme === item.id}
                  onClick={() => setTheme(item.id)}
                  className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs ${
                    theme === item.id ? "bg-card font-medium shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">How much to show</p>
            <Select value={experienceTier} onValueChange={(value) => onExperienceTierChange(value as ExperienceTier)}>
              <SelectTrigger data-testid="profile-tier-select" aria-label="How much to show" className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="simple">Simple</SelectItem>
                <SelectItem value="standard">Standard</SelectItem>
                <SelectItem value="advanced">Advanced</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Standard adds planning tools to the forecast. Advanced also adds system pages.
            </p>
          </div>

          <Button
            className="w-full"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onLogout();
            }}
          >
            <LogOut className="mr-2 h-4 w-4" />
            {busy ? "Signing out..." : "Sign out"}
          </Button>
        </div>
      )}
    </Popover>
  );
}
