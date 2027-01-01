"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { CommandPalette } from "@/components/shell/command-palette";
import { DateRangeControl } from "@/components/shell/date-range-control";
import { navGroups, systemItem } from "@/components/shell/nav-items";
import { NotificationCenter } from "@/components/shell/notification-center";
import { PhoneNav } from "@/components/shell/phone-nav";
import { ProfileMenu } from "@/components/shell/profile-menu";
import { QuickCreateMenu } from "@/components/shell/quick-create-menu";
import { SideNav } from "@/components/shell/side-nav";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocations } from "@/features/locations/hooks";
import { useOrgEventFeed } from "@/features/notifications/hooks";
import { DemoNotice } from "@/features/demo/demo-notice";
import { logout } from "@/lib/api/client";
import { canEdit } from "@/lib/auth/rbac";
import { canSeeSystem } from "@/lib/ux/experience";
import { cn } from "@/lib/utils/cn";
import { useIsMdUp } from "@/lib/utils/use-is-md-up";
import { useAppStore } from "@/store/appStore";

/** The pages whose figures follow the chosen dates. Elsewhere the date picker would do nothing. */
const pagesWithDates = ["/app/dashboard", "/app/assistant", "/app/reports"];
/** Settings, the team pages, the forecast and the assistant always show the whole business. */
const pagesWithLocation = ["/app/dashboard", "/app/alerts", "/app/transactions", "/app/budgets", "/app/inventory", "/app/reports"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const orgs = useAppStore((s) => s.orgs);
  const selectedOrgId = useAppStore((s) => s.selectedOrgId);
  const selectedLocationId = useAppStore((s) => s.selectedLocationId);
  const setSelectedOrgId = useAppStore((s) => s.setSelectedOrgId);
  const setSelectedLocationId = useAppStore((s) => s.setSelectedLocationId);
  const user = useAppStore((s) => s.user);
  const clearSession = useAppStore((s) => s.clearSession);
  const queryClient = useQueryClient();
  const collapsed = useAppStore((s) => s.shellCollapsed);
  const setCollapsed = useAppStore((s) => s.setShellCollapsed);
  const experienceTier = useAppStore((s) => s.experienceTier);
  const setExperienceTier = useAppStore((s) => s.setExperienceTier);
  const streamStatus = useOrgEventFeed();
  const locations = useLocations().data ?? [];
  const [menuOpen, setMenuOpen] = useState(false);
  const isMdUp = useIsMdUp();

  const role = orgs.find((org) => org.org_id === selectedOrgId)?.role;
  const groups = canSeeSystem(experienceTier) ? [...navGroups, { label: "Advanced", items: [systemItem] }] : navGroups;
  // On a phone the menu always shows its words.
  const iconsOnly = collapsed && isMdUp;
  const showDates = pagesWithDates.some((page) => pathname === page);
  const showLocation = locations.length > 0 && pagesWithLocation.includes(pathname);

  useEffect(() => {
    if (!selectedOrgId) return;
    document.cookie = `ai_coo_selected_org=${selectedOrgId}; path=/; max-age=31536000; SameSite=Lax`;
  }, [selectedOrgId]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [menuOpen]);

  return (
    <div
      className={cn("min-h-screen", isMdUp && "grid h-dvh overflow-hidden")}
      style={isMdUp ? { gridTemplateColumns: collapsed ? "72px minmax(0,1fr)" : "232px minmax(0,1fr)" } : undefined}
    >
      {menuOpen && !isMdUp ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-foreground/30"
          aria-label="Close navigation menu"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "flex h-dvh flex-col gap-5 overflow-y-auto border-r border-border bg-card px-3 py-4",
          !isMdUp && "fixed inset-y-0 left-0 z-50 w-[min(85%,300px)] transition-[transform,visibility] duration-200 ease-out",
          !isMdUp && (menuOpen ? "translate-x-0" : "invisible -translate-x-full"),
        )}
      >
        <div className={cn("flex items-center justify-between", iconsOnly && "flex-col gap-3")}>
          <Link href="/app/dashboard" className="flex items-center gap-2.5 rounded-xl px-2 py-1" aria-label="AI COO, go to Today">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
              AI
            </span>
            {!iconsOnly ? <span className="font-semibold">AI COO</span> : null}
          </Link>
          {isMdUp ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCollapsed(!collapsed)}
              aria-label={collapsed ? "Show the full menu" : "Make the menu smaller"}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </Button>
          ) : (
            <Button variant="ghost" size="icon" onClick={() => setMenuOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </Button>
          )}
        </div>
        <SideNav groups={groups} pathname={pathname} collapsed={iconsOnly} />
      </aside>

      <div className={cn("min-w-0", isMdUp && "h-dvh overflow-y-auto")}>
        <DemoNotice />
        <header className="sticky top-0 z-20 border-b border-border bg-background">
          <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center gap-2 px-4 py-2.5 md:px-6">
            <div className="min-w-0 flex-1 md:max-w-56 md:flex-none">
              <Select
                value={selectedOrgId || orgs[0]?.org_id || "__none__"}
                onValueChange={(value) => {
                  if (value === "__none__") return;
                  setSelectedOrgId(value);
                  queryClient.invalidateQueries();
                  router.refresh();
                }}
              >
                <SelectTrigger aria-label="Organization switcher" className="h-10 border-transparent bg-transparent px-2 text-left font-semibold hover:bg-muted [&>span]:truncate">
                  <SelectValue placeholder="Choose a business" />
                </SelectTrigger>
                <SelectContent>
                  {orgs.length === 0 ? <SelectItem value="__none__">No business yet</SelectItem> : null}
                  {orgs.map((org) => (
                    <SelectItem key={org.org_id} value={org.org_id}>
                      {org.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="order-last flex w-full items-center gap-2 empty:hidden lg:order-none lg:w-auto">
              {showDates ? <DateRangeControl /> : null}
              {showLocation ? (
                <div className="min-w-0 flex-1 md:w-44 md:flex-none">
                  <Select
                    value={selectedLocationId || "__all__"}
                    onValueChange={(value) => {
                      setSelectedLocationId(value === "__all__" ? null : value);
                      for (const key of ["summary", "cashflow", "runway", "budgetVariance", "reports", "transactions"]) {
                        queryClient.invalidateQueries({ queryKey: [key] });
                      }
                    }}
                  >
                    <SelectTrigger aria-label="Location" className="h-10">
                      <SelectValue placeholder="All locations" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">All locations</SelectItem>
                      {locations.map((location) => (
                        <SelectItem key={location.id} value={location.id}>
                          {location.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>

            <div className="ml-auto flex items-center gap-1">
              <CommandPalette
                onAddTransaction={() => router.push("/app/transactions?action=compose")}
                onImportCsv={() => router.push("/app/transactions?action=import")}
                onGenerateReport={() => router.push("/app/reports?action=generate")}
              />
              {canEdit(role) ? (
                <QuickCreateMenu
                  onAddTransaction={() => router.push("/app/transactions?action=compose")}
                  onImportCsv={() => router.push("/app/transactions?action=import")}
                  onGenerateReport={() => router.push("/app/reports?action=generate")}
                />
              ) : null}
              <NotificationCenter streamStatus={streamStatus} />
              <ProfileMenu
                email={user?.demo_expires_at ? "Demo visitor" : user?.email}
                role={role}
                experienceTier={experienceTier}
                onExperienceTierChange={setExperienceTier}
                onLogout={async () => {
                  const home = user?.demo_expires_at ? "/" : "/auth/login";
                  await logout();
                  clearSession();
                  router.replace(home);
                }}
              />
            </div>
          </div>
        </header>
        <main className={cn(!isMdUp && "pb-20")}>
          <PageContainer>{children}</PageContainer>
        </main>
      </div>

      {!isMdUp ? <PhoneNav pathname={pathname} menuOpen={menuOpen} onOpenMenu={() => setMenuOpen(true)} /> : null}
    </div>
  );
}
