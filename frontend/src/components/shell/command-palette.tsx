"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronRight, FileText, Plus, Search, Upload, X } from "lucide-react";

import { navGroups, systemItem } from "@/components/shell/nav-items";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canSeeSystem } from "@/lib/ux/experience";
import { useAppStore } from "@/store/appStore";

type Command = {
  id: string;
  label: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
};

export function CommandPalette({
  onAddTransaction,
  onImportCsv,
  onGenerateReport,
}: {
  onAddTransaction: () => void;
  onImportCsv: () => void;
  onGenerateReport: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const experienceTier = useAppStore((s) => s.experienceTier);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const commands = useMemo<Command[]>(
    () => [
      ...[...navGroups.flatMap((group) => group.items), ...(canSeeSystem(experienceTier) ? [systemItem] : [])].map((item) => ({
        id: item.href,
        label: item.label,
        keywords: item.keywords,
        icon: item.icon,
        run: () => router.push(item.href),
      })),
      { id: "new-tx", label: "Add money in or out", keywords: "create transaction expense revenue income", icon: Plus, run: onAddTransaction },
      { id: "import-csv", label: "Import a file", keywords: "csv upload bank", icon: Upload, run: onImportCsv },
      { id: "generate-report", label: "Make a weekly report", keywords: "generate download", icon: FileText, run: onGenerateReport },
    ],
    [experienceTier, onAddTransaction, onGenerateReport, onImportCsv, router],
  );

  const filtered = commands.filter((command) => {
    const haystack = `${command.label} ${command.keywords}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  });

  useEffect(() => {
    setOpen(false);
    setQuery("");
  }, [pathname]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Search" title="Search (Ctrl+K)">
          <Search className="h-5 w-5" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-foreground/30 dark:bg-background" />
        <Dialog.Content className="fixed left-1/2 top-[14vh] z-[100] w-[min(92vw,720px)] -translate-x-1/2 rounded-2xl border border-border bg-card p-4 shadow-2xl">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <Dialog.Description className="sr-only">
            Find a page or something to do.
          </Dialog.Description>
          <div className="flex items-center gap-3 border-b border-border pb-3">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search pages and actions"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="What are you looking for?"
              className="border-0 bg-transparent px-0"
            />
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close search">
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>
          <div className="mt-3 max-h-[60dvh] overflow-auto">
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                Nothing found. Try another word.
              </div>
            ) : (
              filtered.map((command) => {
                const Icon = command.icon;
                return (
                  <button
                    key={command.id}
                    type="button"
                    className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-muted"
                    onClick={() => {
                      command.run();
                      setOpen(false);
                    }}
                  >
                    <div className="rounded-xl bg-primary/10 p-2 text-primary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="flex-1 text-sm font-medium">{command.label}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                );
              })
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
