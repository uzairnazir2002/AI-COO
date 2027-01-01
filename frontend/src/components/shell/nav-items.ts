import {
  AlertTriangle,
  Boxes,
  FileText,
  Home,
  LineChart,
  type LucideIcon,
  PiggyBank,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; keywords: string };
export type NavGroup = { label: string | null; items: NavItem[] };

const today: NavItem = { href: "/app/dashboard", label: "Today", icon: Home, keywords: "home dashboard summary cash" };
const ask: NavItem = { href: "/app/assistant", label: "Ask AI", icon: Sparkles, keywords: "assistant chat question" };
const alerts: NavItem = { href: "/app/alerts", label: "Alerts", icon: AlertTriangle, keywords: "problems warnings" };
const money: NavItem = { href: "/app/transactions", label: "Money", icon: Wallet, keywords: "transactions income expenses import csv" };

/** The menu, used by the sidebar, the phone bar and the search box. */
export const navGroups: NavGroup[] = [
  { label: null, items: [today, ask, alerts] },
  {
    label: "Finance",
    items: [
      money,
      { href: "/app/budgets", label: "Budgets", icon: PiggyBank, keywords: "limits spending plan" },
      { href: "/app/forecast", label: "Forecast", icon: LineChart, keywords: "future cash next months plan" },
      { href: "/app/reports", label: "Reports", icon: FileText, keywords: "weekly pdf download" },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/app/workforce", label: "Team", icon: Users, keywords: "employees attendance leave payroll hr workforce" },
      { href: "/app/inventory", label: "Stock", icon: Boxes, keywords: "inventory items reorder purchase orders" },
      { href: "/app/settings", label: "Settings", icon: Settings2, keywords: "currency members billing bank security" },
    ],
  },
];

export const systemItem: NavItem = {
  href: "/app/activity",
  label: "System",
  icon: ShieldCheck,
  keywords: "activity admin console jobs health",
};

/** The phone bar. The menu button takes the last place. */
export const phoneItems: NavItem[] = [today, money, ask, alerts];

export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
