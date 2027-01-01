import { AlertCircle, AlertTriangle, Info } from "lucide-react";

import { cn } from "@/lib/utils/cn";
import { severityLabel } from "@/lib/ux/labels";

const marks = {
  HIGH: { icon: AlertCircle, color: "text-danger" },
  MEDIUM: { icon: AlertTriangle, color: "text-warning" },
  LOW: { icon: Info, color: "text-muted-foreground" },
};

/** How urgent an alert is, by shape and colour, with the word for screen readers and on hover. */
export function SeverityMark({ severity, className }: { severity: string; className?: string }) {
  const mark = marks[severity as keyof typeof marks] ?? marks.LOW;
  return (
    <span title={severityLabel(severity)} className={cn("shrink-0", mark.color, className)}>
      <mark.icon className="h-5 w-5" aria-hidden />
      <span className="sr-only">{severityLabel(severity)}:</span>
    </span>
  );
}
