import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type NewTransactionDraft = {
  date: string;
  amount: string;
  type: string;
  category: string;
  vendor: string;
  notes: string;
};

export function CreateTransactionDialog({
  open,
  onOpenChange,
  draft,
  onDraftChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: NewTransactionDraft;
  onDraftChange: (next: NewTransactionDraft) => void;
  onSubmit: () => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Add transaction
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add transaction</DialogTitle>
          <DialogDescription>Something that came in or went out.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit();
          }}
        >
          <Labeled label="Came in or went out?">
            <Select value={draft.type} onValueChange={(value) => onDraftChange({ ...draft, type: value })}>
              <SelectTrigger aria-label="Came in or went out?"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="EXPENSE">Money out (expense)</SelectItem>
                <SelectItem value="REVENUE">Money in (income)</SelectItem>
              </SelectContent>
            </Select>
          </Labeled>
          <Labeled label="Amount">
            <Input
              placeholder="0.00"
              inputMode="decimal"
              value={draft.amount}
              onChange={(e) => onDraftChange({ ...draft, amount: e.target.value })}
              required
            />
          </Labeled>
          <Labeled label="Date">
            <Input type="date" value={draft.date} onChange={(e) => onDraftChange({ ...draft, date: e.target.value })} required />
          </Labeled>
          <Labeled label="Category">
            <Input placeholder="For example Rent" value={draft.category} onChange={(e) => onDraftChange({ ...draft, category: e.target.value })} required />
          </Labeled>
          <Labeled label="Who paid or was paid (optional)">
            <Input placeholder="Customer or supplier" value={draft.vendor} onChange={(e) => onDraftChange({ ...draft, vendor: e.target.value })} />
          </Labeled>
          <Labeled label="Notes (optional)">
            <Input value={draft.notes} onChange={(e) => onDraftChange({ ...draft, notes: e.target.value })} />
          </Labeled>
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit">Add</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

