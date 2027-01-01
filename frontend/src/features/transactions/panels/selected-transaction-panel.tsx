import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLocations } from "@/features/locations/hooks";
import { signedMoney } from "@/features/transactions/services/amount";
import { formatDate } from "@/lib/utils/format";
import type { Transaction } from "@/types/domain";

export function SelectedTransactionPanel({
  transaction,
  editable,
  onEdit,
}: {
  transaction: Transaction;
  editable: boolean;
  onEdit: (tx: Transaction) => void;
}) {
  const location = useLocations().data?.find((item) => item.id === transaction.location_id)?.name;
  const rows: Array<[string, string]> = [
    ["Date", formatDate(transaction.date)],
    ["Type", transaction.type === "REVENUE" ? "Money in" : "Money out"],
    ["Category", transaction.category],
    ["Who", transaction.vendor || "Not given"],
    ["Location", location ?? "Whole business"],
    ["Notes", transaction.notes || "None"],
  ];

  return (
    <div className="space-y-5">
      <p className="text-3xl font-semibold tabular-nums">{signedMoney(transaction)}</p>
      <dl className="divide-y divide-border rounded-xl border border-border text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 px-3 py-2.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {editable ? (
        <Button variant="outline" onClick={() => onEdit(transaction)}>
          <Pencil className="mr-2 h-4 w-4" />
          Edit
        </Button>
      ) : null}
    </div>
  );
}
