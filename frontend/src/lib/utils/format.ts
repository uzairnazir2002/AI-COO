const defaultLocale =
  typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US";

// The selected business's currency and time zone. The store sets them when the business is chosen, so every
// amount and every "today" on screen follows the business, not the visitor's computer.
const business = { currency: "USD", timeZone: undefined as string | undefined };

export function setBusinessFormat(currency: string | undefined, timeZone: string | undefined) {
  business.currency = currency || "USD";
  business.timeZone = timeZone || undefined;
}

export function formatMoney(value: string | number | null | undefined, currency = business.currency, locale = defaultLocale) {
  // Cents are never rounded away: browsers drop them for some currencies (rupees), and 1,250.50 is not 1,251.
  // Large whole amounts go without ".00" so that they are easier to read.
  const n = Math.round(Number(value ?? 0) * 100) / 100;
  const digits = Number.isInteger(n) ? (Math.abs(n) >= 1000 ? 0 : undefined) : 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function formatCompactMoney(value: string | number | null | undefined, currency = business.currency, locale = defaultLocale) {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

export function formatDate(value: string) {
  // "2026-07-01" alone means midnight in London, which is still 30 June in New York.
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return date.toLocaleDateString(defaultLocale, { month: "short", day: "numeric", year: "numeric" });
}

/** "7 Dec", for places where the year is clear. */
export function formatShortDate(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(defaultLocale, { month: "short", day: "numeric" });
}

/** "Friday, January 1". */
export function formatLongDate(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(defaultLocale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function formatMonth(value: string) {
  return new Date(`${value.slice(0, 7)}-01T00:00:00`).toLocaleDateString(defaultLocale, { month: "short", year: "numeric" });
}

export function formatPercent(value: string | number | null | undefined, digits = 1) {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat(defaultLocale, {
    style: "percent",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits > 0 ? 1 : 0,
  }).format(n / 100);
}

export function formatDelta(value: string | number | null | undefined) {
  const n = Number(value ?? 0);
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

/** Today's date where the business is, as YYYY-MM-DD. */
export function todayISO(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: business.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function startOfMonthISO(date = new Date()) {
  return `${todayISO(date).slice(0, 7)}-01`;
}

/** Monday of the current week. */
export function weekStartISO(date = new Date()) {
  const today = todayISO(date);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return shiftDaysISO(today, weekday === 0 ? -6 : 1 - weekday);
}

export function shiftDaysISO(value: string, days: number) {
  // Plain calendar days: worked out in UTC so that clock changes cannot move the date.
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`).getTime();
  const end = new Date(`${to}T00:00:00Z`).getTime();
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}
