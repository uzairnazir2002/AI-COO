"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import { defaultDateRange } from "@/lib/utils/date-range";
import { setBusinessFormat, todayISO } from "@/lib/utils/format";

export type OrgRole = "OWNER" | "EDITOR" | "MANAGER" | "VIEWER";
export type ExperienceTier = "simple" | "standard" | "advanced";

export type MeOrg = { org_id: string; role: OrgRole; name: string; currency: string; timezone: string };
export type MeUser = {
  id: string;
  email: string;
  created_at: string;
  /** Set only for demo visitors: when their made-up business is deleted. */
  demo_expires_at?: string | null;
};

type AppState = {
  selectedOrgId: string | null;
  selectedLocationId: string | null;
  user: MeUser | null;
  orgs: MeOrg[];
  shellCollapsed: boolean;
  experienceTier: ExperienceTier;
  experienceTiersByOrg: Record<string, ExperienceTier>;
  globalDateRange: { from: string; to: string };
  /** The day the user picked these dates. Null while the dates are the default: the last 30 days. */
  dateRangePickedOn: string | null;
  /** A question typed on the Today page, for the chat page to ask. Never saved. */
  questionToAsk: string | null;
  setSelectedOrgId: (orgId: string | null) => void;
  setSelectedLocationId: (locationId: string | null) => void;
  setSession: (user: MeUser, orgs: MeOrg[]) => void;
  setShellCollapsed: (collapsed: boolean) => void;
  setExperienceTier: (tier: ExperienceTier) => void;
  setExperienceTierForOrg: (orgId: string, tier: ExperienceTier) => void;
  setGlobalDateRange: (range: { from: string; to: string }) => void;
  setQuestionToAsk: (question: string | null) => void;
  clearSession: () => void;
};

/** Point money and dates at the chosen business, and move the default dates to its calendar. */
function followBusiness(orgs: MeOrg[], orgId: string | null, state: AppState) {
  const org = orgs.find((o) => o.org_id === orgId);
  setBusinessFormat(org?.currency, org?.timezone);
  return state.dateRangePickedOn === null ? { globalDateRange: defaultDateRange() } : {};
}

function normalizeDateRange(range: { from: string; to: string }) {
  if (range.from <= range.to) return range;
  const fallbackFrom = `${range.to.slice(0, 7)}-01`;
  return { from: fallbackFrom <= range.to ? fallbackFrom : range.to, to: range.to };
}

function persistSelectedOrgCookie(selectedOrgId: string | null) {
  if (typeof document === "undefined") return;
  if (selectedOrgId) {
    document.cookie = `ai_coo_selected_org=${selectedOrgId}; path=/; max-age=31536000; SameSite=Lax`;
    return;
  }
  document.cookie = "ai_coo_selected_org=; path=/; max-age=0; SameSite=Lax";
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      globalDateRange: defaultDateRange(),
      dateRangePickedOn: null,
      selectedOrgId: null,
      selectedLocationId: null,
      user: null,
      orgs: [],
      shellCollapsed: false,
      experienceTier: "simple",
      experienceTiersByOrg: {},
      questionToAsk: null,
      setSelectedOrgId: (selectedOrgId) => {
        persistSelectedOrgCookie(selectedOrgId);
        const byOrg = get().experienceTiersByOrg;
        const tier = selectedOrgId ? byOrg[selectedOrgId] || "simple" : "simple";
        set({
          selectedOrgId,
          selectedLocationId: null,
          experienceTier: tier,
          ...followBusiness(get().orgs, selectedOrgId, get()),
        });
      },
      setSelectedLocationId: (selectedLocationId) => set({ selectedLocationId }),
      setSession: (user, orgs) => {
        const prev = get().selectedOrgId;
        const selectedOrgId = prev && orgs.some((o) => o.org_id === prev) ? prev : orgs[0]?.org_id ?? null;
        const byOrg = get().experienceTiersByOrg;
        const experienceTier = selectedOrgId ? byOrg[selectedOrgId] || "simple" : "simple";
        persistSelectedOrgCookie(selectedOrgId);
        // This also runs when the session is refreshed: keep the chosen location unless the business changed.
        const selectedLocationId = selectedOrgId === prev ? get().selectedLocationId : null;
        set({
          user,
          orgs,
          selectedOrgId,
          selectedLocationId,
          experienceTier,
          ...followBusiness(orgs, selectedOrgId, get()),
        });
      },
      setShellCollapsed: (shellCollapsed) => set({ shellCollapsed }),
      setExperienceTier: (experienceTier) => {
        const selectedOrgId = get().selectedOrgId;
        if (!selectedOrgId) {
          set({ experienceTier });
          return;
        }
        const nextByOrg = { ...get().experienceTiersByOrg, [selectedOrgId]: experienceTier };
        set({ experienceTier, experienceTiersByOrg: nextByOrg });
      },
      setExperienceTierForOrg: (orgId, experienceTier) => {
        const nextByOrg = { ...get().experienceTiersByOrg, [orgId]: experienceTier };
        set((state) => ({
          experienceTiersByOrg: nextByOrg,
          experienceTier: state.selectedOrgId === orgId ? experienceTier : state.experienceTier,
        }));
      },
      setGlobalDateRange: (globalDateRange) => set({ globalDateRange: normalizeDateRange(globalDateRange), dateRangePickedOn: todayISO() }),
      setQuestionToAsk: (questionToAsk) => set({ questionToAsk }),
      clearSession: () => {
        persistSelectedOrgCookie(null);
        set({ selectedOrgId: null, selectedLocationId: null, user: null, orgs: [], experienceTier: "simple", questionToAsk: null });
      },
    }),
    {
      name: "ai-coo-app-store",
      merge: (persisted, current) => {
        const persistedState = (persisted as Partial<AppState> | undefined) ?? {};
        // Dates picked on an earlier day would quietly leave out everything since then.
        const keepDates = persistedState.globalDateRange && persistedState.dateRangePickedOn === todayISO();
        return {
          ...current,
          ...persistedState,
          globalDateRange: keepDates
            ? normalizeDateRange(persistedState.globalDateRange!)
            : current.globalDateRange,
          dateRangePickedOn: keepDates ? persistedState.dateRangePickedOn! : null,
        };
      },
      partialize: (s) => ({
        selectedOrgId: s.selectedOrgId,
        selectedLocationId: s.selectedLocationId,
        shellCollapsed: s.shellCollapsed,
        experienceTier: s.experienceTier,
        experienceTiersByOrg: s.experienceTiersByOrg,
        globalDateRange: s.globalDateRange,
        dateRangePickedOn: s.dateRangePickedOn,
      }),
    },
  ),
);
