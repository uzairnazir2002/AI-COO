import { formatMoney } from "@/lib/utils/format";
import type { Transaction } from "@/types/domain";

/** Money out with a minus, money in with a plus, so a list can be read without looking at the type. */
export function signedMoney(row: Pick<Transaction, "amount" | "type">) {
  return `${row.type === "REVENUE" ? "+" : "\u2212"}${formatMoney(Math.abs(Number(row.amount)))}`;
}
