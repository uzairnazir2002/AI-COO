"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils/cn";

/** A small panel under its button. It closes on a click outside it, on Escape, and when `children` calls `close`. */
export function Popover({
  trigger,
  children,
  align = "right",
  className,
  panelClassName,
}: {
  trigger: (props: { onClick: () => void; "aria-expanded": boolean }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: "left" | "right";
  className?: string;
  panelClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(event: MouseEvent) {
      const target = event.target as Element;
      // The options of a select are drawn outside this panel; closing here would drop the choice being clicked.
      if (target.closest?.('[role="listbox"]')) return;
      if (!rootRef.current?.contains(target)) setOpen(false);
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      {trigger({ onClick: () => setOpen((value) => !value), "aria-expanded": open })}
      {open ? (
        <div
          className={cn(
            "absolute z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-card p-2 shadow-xl",
            align === "right" ? "right-0" : "left-0",
            panelClassName,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}
