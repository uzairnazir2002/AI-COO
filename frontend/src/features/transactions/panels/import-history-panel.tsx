import { Download } from "lucide-react";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { plainWords } from "@/lib/ux/labels";
import type { ImportHistoryItem } from "@/types/domain";

function rows(count: number, what: string) {
  return `${count.toLocaleString()} ${what}`;
}

export function ImportHistoryPanel({
  items,
  onDownloadErrors,
  onImport,
}: {
  items: ImportHistoryItem[];
  onDownloadErrors: (id: string) => Promise<void>;
  onImport?: () => void;
}) {
  return (
    <Panel>
      <PanelHeader className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Imported files</h2>
        {onImport ? (
          <Button size="sm" variant="outline" onClick={onImport}>
            Import another file
          </Button>
        ) : null}
      </PanelHeader>
      {items.length === 0 ? (
        <PanelBody className="text-sm text-muted-foreground">
          No files yet. You can import a list of income and expenses that your bank or accounting program saved as CSV.
        </PanelBody>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} data-testid="imported-file" className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium">
                  <span className="truncate">{item.file_name || "File without a name"}</span>
                  <Badge variant="secondary">{plainWords(item.status)}</Badge>
                </p>
                <p className="mt-1 text-muted-foreground">
                  {[
                    rows(item.inserted_count, "added"),
                    item.duplicate_count > 0 ? rows(item.duplicate_count, "already there") : "",
                    item.error_count > 0 ? rows(item.error_count, "with a problem") : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              {item.error_count > 0 ? (
                <Button variant="outline" size="sm" onClick={() => void onDownloadErrors(item.id)}>
                  <Download className="mr-2 h-4 w-4" />
                  Download the problems
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
