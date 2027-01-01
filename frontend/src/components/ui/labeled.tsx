import { cn } from "@/lib/utils/cn";

/** A field with its name above it. The name stays readable after typing, unlike a placeholder. */
export function Labeled({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={cn("block space-y-1 text-sm", className)}>
      <span className="text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
