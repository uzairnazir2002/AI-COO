"use client";

import { useState } from "react";

import type { TxFilters } from "@/components/common/filters-bar";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";

export function AdvancedFiltersPanel({
  filters,
  onChange,
}: {
  filters: TxFilters;
  onChange: (next: TxFilters) => void;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:grid-cols-3 lg:grid-cols-5">
      <Input
        placeholder="Search names and notes"
        value={filters.q}
        onChange={(e) => onChange({ ...filters, q: e.target.value })}
      />
      <Button
        type="button"
        variant="outline"
        className="md:hidden"
        aria-expanded={showAdvanced}
        data-testid="transactions-more-filters-toggle"
        onClick={() => setShowAdvanced((value) => !value)}
      >
        Filter
      </Button>
      <div className={cn("col-span-2 grid-cols-2 gap-2 md:contents", showAdvanced ? "grid" : "hidden")}>
        <Select
          value={filters.type || "__all__"}
          onValueChange={(value) => onChange({ ...filters, type: value === "__all__" ? "" : value })}
        >
          <SelectTrigger aria-label="Money in or out">
            <SelectValue placeholder="In and out" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">In and out</SelectItem>
            <SelectItem value="REVENUE">Money in</SelectItem>
            <SelectItem value="EXPENSE">Money out</SelectItem>
          </SelectContent>
        </Select>
        <Input aria-label="From date" type="date" value={filters.from} onChange={(e) => onChange({ ...filters, from: e.target.value })} />
        <Input aria-label="To date" type="date" value={filters.to} onChange={(e) => onChange({ ...filters, to: e.target.value })} />
        <Input
          placeholder="Category"
          value={filters.category}
          onChange={(e) => onChange({ ...filters, category: e.target.value })}
        />
      </div>
    </div>
  );
}
