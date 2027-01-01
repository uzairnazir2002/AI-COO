import type { InventoryForecastItem, InventoryItem } from "@/types/domain";

/** An item together with what the app works out about it. */
export type StockRow = {
  item: InventoryItem;
  forecast?: InventoryForecastItem;
  left: number;
  status: { text: string; tone: "danger" | "warning" | "ok" };
};

export function toStockRow(item: InventoryItem, forecast?: InventoryForecastItem): StockRow {
  const left = Number(forecast?.on_hand_qty ?? 0);
  const low = left < Number(item.reorder_point);
  let status: StockRow["status"] = { text: "Enough", tone: "ok" };
  if (left <= 0) status = { text: "None left", tone: "danger" };
  else if (forecast?.risk_level === "HIGH") status = { text: "Runs out soon", tone: "danger" };
  else if (low || forecast?.risk_level === "MEDIUM") status = { text: "Getting low", tone: "warning" };
  return { item, forecast, left, status };
}

export function daysLeft(row: StockRow) {
  if (!row.forecast?.days_of_cover || row.left <= 0) return null;
  const days = Math.round(Number(row.forecast.days_of_cover));
  return days > 365 ? "more than a year" : `about ${days} ${days === 1 ? "day" : "days"}`;
}
