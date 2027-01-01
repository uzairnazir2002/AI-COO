"use client";

import { FilePlus2, Plus, ReceiptText, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";

export function QuickCreateMenu({
  onAddTransaction,
  onImportCsv,
  onGenerateReport,
}: {
  onAddTransaction: () => void;
  onImportCsv: () => void;
  onGenerateReport: () => void;
}) {
  const actions = [
    { label: "Money in or out", icon: ReceiptText, onClick: onAddTransaction },
    { label: "Import a file", icon: Upload, onClick: onImportCsv },
    { label: "Weekly report", icon: FilePlus2, onClick: onGenerateReport },
  ];

  return (
    <Popover
      panelClassName="w-52"
      trigger={(props) => (
        <Button {...props} variant="ghost" size="icon" aria-label="Quick create">
          <Plus className="h-5 w-5" />
        </Button>
      )}
    >
      {(close) =>
        actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-muted"
            onClick={() => {
              close();
              action.onClick();
            }}
          >
            <action.icon className="h-4 w-4 text-muted-foreground" />
            {action.label}
          </button>
        ))
      }
    </Popover>
  );
}
