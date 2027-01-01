"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type SavedViewOption = {
  id: string;
  name: string;
};

export function SavedViewSelector({
  views,
  selectedId,
  onSelect,
  onSave,
  onDelete,
}: {
  views: SavedViewOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  onSave: (name: string, existingId?: string) => void;
  onDelete: (id: string) => void;
}) {
  const [draftName, setDraftName] = useState("");

  useEffect(() => {
    const current = views.find((view) => view.id === selectedId);
    setDraftName(current?.name ?? "");
  }, [selectedId, views]);

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="saved-view-selector">
      {views.length > 0 ? (
        <Select value={selectedId || "__none__"} onValueChange={(value) => onSelect(value === "__none__" ? "" : value)}>
          <SelectTrigger aria-label="Saved filters" className="h-9 w-44">
            <SelectValue placeholder="Saved filters" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Saved filters</SelectItem>
            {views.map((view) => (
              <SelectItem key={view.id} value={view.id}>
                {view.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <Popover
        align="left"
        panelClassName="p-4"
        trigger={(props) => (
          <Button {...props} size="sm" variant="ghost">
            {selectedId ? "Change saved filter" : "Save this filter"}
          </Button>
        )}
      >
        {(close) => (
          <div className="space-y-3">
            <Input
              aria-label="Name of the saved filter"
              placeholder="Name, for example Rent"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={draftName.trim().length === 0}
                onClick={() => {
                  onSave(draftName.trim(), selectedId || undefined);
                  close();
                }}
              >
                Save
              </Button>
              {selectedId ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onDelete(selectedId);
                    close();
                  }}
                >
                  Delete
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </Popover>
    </div>
  );
}
