import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import type { Transaction } from "@/types/domain";

export function EditTransactionDialog({
  transaction,
  onClose,
  onSave,
}: {
  transaction: Transaction | null;
  onClose: () => void;
  onSave: (payload: { date: string; amount: string; category: string; vendor: string; notes: string }) => Promise<void>;
}) {
  return (
    <Dialog open={Boolean(transaction)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit transaction</DialogTitle>
        </DialogHeader>
        {transaction ? (
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              await onSave({
                date: String(formData.get("date")),
                amount: String(formData.get("amount")),
                category: String(formData.get("category")),
                vendor: String(formData.get("vendor") || ""),
                notes: String(formData.get("notes") || ""),
              });
            }}
          >
            <Labeled label="Date">
              <Input name="date" type="date" defaultValue={transaction.date} required />
            </Labeled>
            <Labeled label="Amount">
              <Input name="amount" defaultValue={transaction.amount} inputMode="decimal" required />
            </Labeled>
            <Labeled label="Category">
              <Input name="category" defaultValue={transaction.category} required />
            </Labeled>
            <Labeled label="Who paid or was paid">
              <Input name="vendor" defaultValue={transaction.vendor || ""} />
            </Labeled>
            <Labeled label="Notes" className="md:col-span-2">
              <Input name="notes" defaultValue={transaction.notes || ""} />
            </Labeled>
            <div className="flex justify-end gap-2 md:col-span-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

