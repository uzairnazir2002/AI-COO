import { formatDate, formatMoney } from "@/lib/utils/format";
import type { Alert } from "@/types/domain";

type Kind = "money" | "percent" | "date" | "number";

/** The figures an alert carries that are worth showing, in reading order. Anything else in it is for the system. */
const facts: Array<[key: string, label: string, kind: Kind]> = [
  ["planned_amount", "Planned", "money"],
  ["actual_amount", "Spent so far", "money"],
  ["variance_amount", "Over by", "money"],
  ["latest", "This month so far", "money"],
  ["baseline", "A usual month", "money"],
  ["latest_net", "Profit last month", "money"],
  ["previous_net", "Profit the month before", "money"],
  ["cash_balance", "Cash today", "money"],
  ["monthly_burn", "Average loss per month", "money"],
  ["runway_days", "Days until cash runs out", "number"],
  ["threshold_days", "You want a warning below (days)", "number"],
  ["share_pct", "Share of your spending", "percent"],
  ["threshold_pct", "You want a warning above", "percent"],
  ["on_hand_qty", "In stock", "number"],
  ["reorder_point", "Order more at", "number"],
  ["units_per_day", "Used per day", "number"],
  ["days_of_cover", "Days it will last", "number"],
  ["projected_stockout_date", "May run out on", "date"],
  ["absent", "Times absent", "number"],
  ["total", "Times expected", "number"],
  ["threshold_minutes", "Overtime limit (minutes)", "number"],
];

export function alertFacts(alert: Alert): Array<{ label: string; value: string }> {
  return facts.flatMap(([key, label, kind]) => {
    const raw = alert.meta?.[key];
    if (typeof raw !== "string" && typeof raw !== "number") return [];
    if (kind === "date") return [{ label, value: formatDate(String(raw)) }];
    const number = Number(raw);
    if (!Number.isFinite(number)) return [];
    const value =
      kind === "money" ? formatMoney(number) : kind === "percent" ? `${Math.round(number)}%` : number.toLocaleString();
    return [{ label, value }];
  });
}

/** Where to go to do something about an alert. */
export function alertPlace(alert: Alert): { href: string; label: string } {
  const subkind = String(alert.meta?.subkind ?? "");
  if (subkind === "BUDGET_THRESHOLD") return { href: "/app/budgets", label: "Open budgets" };
  if (subkind.includes("LEAVE")) return { href: "/app/workforce/leave", label: "Open leave requests" };
  if (subkind.includes("PAYROLL")) return { href: "/app/workforce/payroll", label: "Open payroll" };
  if (/CHECKOUT|LATENESS|ABSENTEEISM|OVERTIME/.test(subkind)) {
    return { href: "/app/workforce/attendance", label: "Open attendance" };
  }
  if (subkind.includes("ANNOUNCEMENT")) return { href: "/app/workforce/communications", label: "Open messages" };
  if (subkind.includes("CONTRACT")) return { href: "/app/workforce/employees", label: "Open employees" };
  if (alert.kind === "RUNWAY") return { href: "/app/forecast", label: "Open forecast" };
  if (alert.kind === "INVENTORY") return { href: "/app/inventory", label: "Open stock" };
  if (alert.kind === "WORKFORCE") return { href: "/app/workforce", label: "Open team" };
  return { href: "/app/transactions", label: "Open money" };
}
