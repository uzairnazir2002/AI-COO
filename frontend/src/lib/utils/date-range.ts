import { daysBetween, formatDate, shiftDaysISO, startOfMonthISO, todayISO } from "@/lib/utils/format";

export type DateRange = { from: string; to: string };

/** The last day of the month that `date` is in. */
function endOfMonth(date: string) {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** What the app opens with. "This month" would be almost empty on the first days of a month. */
export function defaultDateRange(): DateRange {
  const to = todayISO();
  return { from: shiftDaysISO(to, -29), to };
}

export function datePresets(): Array<DateRange & { label: string }> {
  const to = todayISO();
  const monthStart = startOfMonthISO();
  const lastMonthEnd = shiftDaysISO(monthStart, -1);
  return [
    { label: "Last 30 days", ...defaultDateRange() },
    { label: "This month", from: monthStart, to },
    { label: "Last month", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
    { label: "Last 90 days", from: shiftDaysISO(to, -89), to },
    { label: "This year", from: `${to.slice(0, 4)}-01-01`, to },
  ];
}

/** The dates to compare with: the same days of the month before for dates from the 1st, else as many days just before. */
export function previousRange({ from, to }: DateRange): DateRange {
  const dayBefore = shiftDaysISO(from, -1);
  if (from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7)) {
    const sameDay = `${dayBefore.slice(0, 7)}-${to.slice(8)}`;
    return { from: `${dayBefore.slice(0, 7)}-01`, to: to === endOfMonth(to) || sameDay > dayBefore ? dayBefore : sameDay };
  }
  return { from: shiftDaysISO(from, -daysBetween(from, to)), to: dayBefore };
}

export function formatRange(from: string, to: string) {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}
