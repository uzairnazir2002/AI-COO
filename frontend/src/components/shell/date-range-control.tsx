"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { datePresets, formatRange } from "@/lib/utils/date-range";
import { useAppStore } from "@/store/appStore";

export function DateRangeControl() {
  const range = useAppStore((s) => s.globalDateRange);
  const setRange = useAppStore((s) => s.setGlobalDateRange);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    if (from && to && (from !== range.from || to !== range.to)) {
      setRange({ from, to });
    }
  }, [searchParams, range.from, range.to, setRange]);

  function updateRange(next: { from: string; to: string }) {
    if (!next.from || !next.to) return;
    setRange(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set("from", next.from);
    params.set("to", next.to);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  const presets = datePresets();
  const chosen = presets.find((preset) => preset.from === range.from && preset.to === range.to);

  return (
    <Popover
      align="left"
      className="min-w-0 flex-1 md:flex-none"
      panelClassName="w-72"
      trigger={(props) => (
        <Button
          {...props}
          variant="outline"
          className="w-full justify-start px-3 md:w-auto"
          aria-label={`Dates: ${chosen?.label ?? formatRange(range.from, range.to)}`}
        >
          <CalendarRange className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{chosen?.label ?? formatRange(range.from, range.to)}</span>
        </Button>
      )}
    >
      {(close) => (
        <>
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="flex min-h-10 w-full items-center justify-between rounded-xl px-3 text-left text-sm hover:bg-muted"
              onClick={() => {
                updateRange(preset);
                close();
              }}
            >
              {preset.label}
              {preset === chosen ? <Check className="h-4 w-4 text-primary" /> : null}
            </button>
          ))}
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border p-2 pt-3">
            <label className="space-y-1 text-xs text-muted-foreground">
              From
              <Input
                aria-label="Global from date"
                type="date"
                value={range.from}
                onChange={(event) => updateRange({ ...range, from: event.target.value })}
                className="px-2 text-foreground"
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              To
              <Input
                aria-label="Global to date"
                type="date"
                value={range.to}
                onChange={(event) => updateRange({ ...range, to: event.target.value })}
                className="px-2 text-foreground"
              />
            </label>
          </div>
        </>
      )}
    </Popover>
  );
}
