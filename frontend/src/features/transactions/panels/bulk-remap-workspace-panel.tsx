import { Panel } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type BulkRemapState = {
  from_category: string;
  to_category: string;
  from_date: string;
  to_date: string;
};

export function BulkRemapWorkspacePanel({
  pending,
  state,
  onStateChange,
  onRemap,
}: {
  pending: boolean;
  state: BulkRemapState;
  onStateChange: (next: BulkRemapState) => void;
  onRemap: () => Promise<void>;
}) {
  function field(label: string, key: keyof BulkRemapState, type: "text" | "date", testId?: string) {
    return (
      <label className="block space-y-1 text-xs text-muted-foreground">
        {label}
        <Input
          type={type}
          data-testid={testId}
          className="text-foreground"
          value={state[key]}
          onChange={(event) => onStateChange({ ...state, [key]: event.target.value })}
        />
      </label>
    );
  }

  return (
    <Panel>
      <details>
        <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">Rename a category</summary>
        <div className="space-y-3 px-5 pb-5">
          {field("Category now", "from_category", "text", "bulk-remap-from-category")}
          {field("New name", "to_category", "text", "bulk-remap-to-category")}
          <div className="grid grid-cols-2 gap-2">
            {field("From", "from_date", "date")}
            {field("To", "to_date", "date")}
          </div>
          <Button
            className="w-full"
            data-testid="bulk-remap-submit"
            disabled={!state.from_category || !state.to_category || pending}
            onClick={() => void onRemap()}
          >
            Rename
          </Button>
        </div>
      </details>
    </Panel>
  );
}
