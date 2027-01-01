"use client";

import { type FormEvent, useState } from "react";

import { useToast } from "@/components/common/use-toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateInventoryItem, useCreateInventoryPurchaseOrder, useCreateInventoryStockEvent } from "@/features/inventory/hooks";
import type { StockRow } from "@/features/inventory/types";
import { formatDate, shiftDaysISO, todayISO } from "@/lib/utils/format";

/** A number that is zero or more, or null when the text is something else. */
function amount(text: string) {
  const value = Number(text);
  return text.trim() && Number.isFinite(value) && value >= 0 ? value : null;
}

function FormDialog({
  title,
  description,
  save,
  pending,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  save: string;
  pending: boolean;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const toast = useToast();
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await onSubmit();
    } catch (error) {
      toast.toast({ title: "It could not be saved", description: error instanceof Error ? error.message : undefined, variant: "danger" });
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          {children}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddItemDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const create = useCreateInventoryItem();
  const receive = useCreateInventoryStockEvent();
  const [form, setForm] = useState({ name: "", code: "", have: "", cost: "", low: "" });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }),
  });

  return (
    <FormDialog
      title="Add an item"
      save="Add item"
      pending={create.isPending || receive.isPending}
      onClose={onClose}
      onSubmit={async () => {
        const have = amount(form.have || "0");
        const cost = amount(form.cost || "0");
        const low = amount(form.low || "0");
        if (have === null || cost === null || low === null) throw new Error("Use numbers, zero or more.");
        const { item } = await create.mutateAsync({ sku: form.code.trim(), name: form.name.trim(), unit_cost: String(cost), reorder_point: String(low) });
        onClose();
        // The item exists from here on, so a failure below must not ask for it to be added again.
        try {
          if (have > 0) await receive.mutateAsync({ item_id: item.id, event_type: "INBOUND", quantity: String(have) });
          toast.toast({ title: "Item added", variant: "success" });
        } catch {
          toast.toast({ title: "Item added, but not how many you have", description: "Open the item and use Stock came in.", variant: "danger" });
        }
      }}
    >
      <Labeled label="Name">
        <Input placeholder="For example Floor cleaner 5L" {...field("name")} required />
      </Labeled>
      <Labeled label="Code">
        <Input placeholder="For example FC-01" {...field("code")} required />
      </Labeled>
      <Labeled label="How many do you have now?">
        <Input placeholder="0" inputMode="decimal" {...field("have")} />
      </Labeled>
      <Labeled label="What does one cost?">
        <Input placeholder="0.00" inputMode="decimal" {...field("cost")} />
      </Labeled>
      <Labeled label="Warn me when fewer than this are left" className="sm:col-span-2">
        <Input placeholder="0" inputMode="decimal" {...field("low")} />
      </Labeled>
    </FormDialog>
  );
}

const changes = {
  OUTBOUND: { label: "Stock went out (used or sold)", quantity: "How many went out?" },
  INBOUND: { label: "Stock came in", quantity: "How many came in?" },
  ADJUSTMENT: { label: "I counted it", quantity: "How many are there?" },
} as const;

export function ChangeStockDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const toast = useToast();
  const record = useCreateInventoryStockEvent();
  const [type, setType] = useState<keyof typeof changes>("OUTBOUND");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");

  return (
    <FormDialog
      title={`Change stock of ${row.item.name}`}
      description={`The app counts ${row.left} now.`}
      save="Save"
      pending={record.isPending}
      onClose={onClose}
      onSubmit={async () => {
        const entered = amount(quantity);
        if (entered === null || (entered === 0 && type !== "ADJUSTMENT")) throw new Error("Enter how many, as a number.");
        // A count is saved as the difference with what the app thought there was.
        const change = type === "ADJUSTMENT" ? Math.round((entered - row.left) * 1000) / 1000 : entered;
        if (change !== 0) {
          await record.mutateAsync({ item_id: row.item.id, event_type: type, quantity: String(change), reference: note.trim() || undefined });
        }
        toast.toast({ title: "Stock updated", variant: "success" });
        onClose();
      }}
    >
      <Labeled label="What happened?" className="sm:col-span-2">
        <Select value={type} onValueChange={(value) => setType(value as keyof typeof changes)}>
          <SelectTrigger aria-label="What happened?">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(changes).map(([value, { label }]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Labeled>
      <Labeled label={changes[type].quantity}>
        <Input placeholder="0" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
      </Labeled>
      <Labeled label="Note (optional)">
        <Input value={note} onChange={(event) => setNote(event.target.value)} />
      </Labeled>
    </FormDialog>
  );
}

export function OrderDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const toast = useToast();
  const order = useCreateInventoryPurchaseOrder();
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState(() => shiftDaysISO(todayISO(), 14));
  const [cost, setCost] = useState("");
  const [reference, setReference] = useState("");

  return (
    <FormDialog
      title={`Note an order of ${row.item.name}`}
      description="This keeps track of what is on its way. It does not send anything to your supplier."
      save="Save order"
      pending={order.isPending}
      onClose={onClose}
      onSubmit={async () => {
        const count = amount(quantity);
        const price = cost.trim() ? amount(cost) : undefined;
        if (!count || price === null) throw new Error("Use numbers for how many and the price.");
        await order.mutateAsync({
          item_id: row.item.id,
          quantity: String(count),
          expected_date: date,
          unit_cost: price === undefined ? undefined : String(price),
          external_ref: reference.trim() || undefined,
        });
        toast.toast({ title: "Order saved", description: `Expected on ${formatDate(date)}.`, variant: "success" });
        onClose();
      }}
    >
      <Labeled label="How many?">
        <Input placeholder="0" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
      </Labeled>
      <Labeled label="Expected on">
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
      </Labeled>
      <Labeled label="Price of one (optional)">
        <Input placeholder="0.00" inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} />
      </Labeled>
      <Labeled label="Order number (optional)">
        <Input value={reference} onChange={(event) => setReference(event.target.value)} />
      </Labeled>
    </FormDialog>
  );
}
