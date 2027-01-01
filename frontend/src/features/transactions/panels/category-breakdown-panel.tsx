import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { formatMoney } from "@/lib/utils/format";

type CategoryRow = { category: string; value: number };

export function CategoryBreakdownPanel({
  categoryBreakdown,
  onSelect,
}: {
  categoryBreakdown: CategoryRow[];
  onSelect: (category: string) => void;
}) {
  const largest = Math.max(...categoryBreakdown.map((row) => row.value), 1);
  return (
    <Panel>
      <PanelHeader>
        <h2 className="text-base font-semibold">Where the money went</h2>
        <p className="text-sm text-muted-foreground">Money out in this list</p>
      </PanelHeader>
      <PanelBody className="space-y-1 px-3">
        {categoryBreakdown.length === 0 ? <p className="px-2 text-sm text-muted-foreground">No money out in this list.</p> : null}
        {categoryBreakdown.map((row) => (
          <button
            key={row.category}
            type="button"
            title={row.category === "Other" ? undefined : `Show only ${row.category}`}
            disabled={row.category === "Other"}
            className="block w-full space-y-1.5 rounded-xl px-2 py-2 text-left text-sm enabled:hover:bg-muted/60"
            onClick={() => onSelect(row.category)}
          >
            <span className="flex justify-between gap-3">
              <span className="truncate">{row.category}</span>
              <span className="shrink-0 font-medium tabular-nums">{formatMoney(row.value)}</span>
            </span>
            <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-[var(--money-out)]" style={{ width: `${(row.value / largest) * 100}%` }} />
            </span>
          </button>
        ))}
      </PanelBody>
    </Panel>
  );
}
