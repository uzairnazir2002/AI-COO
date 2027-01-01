export type NumericSeriesPoint = {
  date?: string;
  label?: string;
  [key: string]: string | number | undefined;
};

export function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export type CategoryBreakdownRow = {
  category: string;
  value: number;
  percentage: number;
};

export function buildCategoryBreakdown(
  rows: Array<{ category?: string | null; amount?: string | number | null }>,
  maxCategories = 6,
): CategoryBreakdownRow[] {
  const buckets = new Map<string, number>();
  for (const row of rows) {
    const category = (row.category || "Uncategorized").trim() || "Uncategorized";
    const amount = Math.abs(toNumber(row.amount));
    buckets.set(category, (buckets.get(category) || 0) + amount);
  }
  const sorted = Array.from(buckets.entries())
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value);
  if (sorted.length === 0) return [];
  const head = sorted.slice(0, maxCategories);
  const tail = sorted.slice(maxCategories);
  if (tail.length > 0) {
    const other = tail.reduce((acc, row) => acc + row.value, 0);
    head.push({ category: "Other", value: other });
  }
  const total = head.reduce((acc, row) => acc + row.value, 0) || 1;
  return head.map((row) => ({
    category: row.category,
    value: row.value,
    percentage: (row.value / total) * 100,
  }));
}

export function alertImpactValue(meta: Record<string, unknown> | null | undefined): number {
  if (!meta) return 0;
  return Math.max(
    Math.abs(toNumber(meta.impact)),
    Math.abs(toNumber(meta.variance_pct)),
    Math.abs(toNumber(meta.share_pct)),
  );
}

