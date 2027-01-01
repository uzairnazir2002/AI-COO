import { formatMonth, formatShortDate } from "@/lib/utils/format";

export type MoneyPoint = { date: string; revenue: number; expense: number };
export type Step = "day" | "week" | "month";

export function pointLabel(date: string, step: Step) {
  return step === "month" ? formatMonth(date.slice(0, 7)) : formatShortDate(date);
}
