"use client";

import { type FormEvent, useState } from "react";

import { useToast } from "@/components/common/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateBudget, useUpdateBudget } from "@/features/budgets/hooks";
import { formatMonth } from "@/lib/utils/format";
import type { Budget } from "@/types/domain";

export type BudgetToEdit = Budget;

/** Adds a budget, or changes the amount and notes of an existing one. */
export function BudgetDialog({ month, budget, onClose }: { month: string; budget: BudgetToEdit | null; onClose: () => void }) {
  const toast = useToast();
  const create = useCreateBudget();
  const update = useUpdateBudget();
  const [category, setCategory] = useState("");
  const [type, setType] = useState<"EXPENSE" | "REVENUE">("EXPENSE");
  const [amount, setAmount] = useState(budget?.planned_amount ?? "");
  const [notes, setNotes] = useState(budget?.notes ?? "");

  async function save(event: FormEvent) {
    event.preventDefault();
    const planned = Number(amount);
    if (!amount.trim() || !Number.isFinite(planned) || planned < 0) {
      toast.toast({ title: "Enter the amount as a number, for example 1200", variant: "danger" });
      return;
    }
    try {
      if (budget) {
        await update.mutateAsync({ budgetId: budget.id, planned_amount: String(planned), notes: notes.trim() || undefined });
      } else {
        await create.mutateAsync({
          category: category.trim(),
          period_month: `${month}-01`,
          budget_type: type,
          planned_amount: String(planned),
          notes: notes.trim() || undefined,
        });
      }
      toast.toast({ title: "Budget saved", variant: "success" });
      onClose();
    } catch (error) {
      toast.toast({ title: "The budget could not be saved", description: error instanceof Error ? error.message : undefined, variant: "danger" });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{budget ? `Change the ${budget.category} budget` : "Add a budget"}</DialogTitle>
          <DialogDescription>For {formatMonth(month)}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => void save(event)}>
          {budget ? null : (
            <>
              <Labeled label="Category">
                <Input placeholder="For example Fuel" value={category} onChange={(event) => setCategory(event.target.value)} required />
              </Labeled>
              <Labeled label="What is it for?">
                <Select value={type} onValueChange={(value) => setType(value as "EXPENSE" | "REVENUE")}>
                  <SelectTrigger aria-label="What is it for?">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXPENSE">A cost</SelectItem>
                    <SelectItem value="REVENUE">An income goal</SelectItem>
                  </SelectContent>
                </Select>
              </Labeled>
            </>
          )}
          <Labeled label="Amount for the month">
            <Input placeholder="0.00" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          </Labeled>
          <Labeled label="Notes (optional)">
            <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Labeled>
          <p className="text-xs text-muted-foreground md:col-span-2">Use the same category name as on the Money page, so the spending is counted.</p>
          <div className="flex justify-end gap-2 md:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || update.isPending}>
              Save budget
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
