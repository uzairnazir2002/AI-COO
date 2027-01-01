"use client";

import { PageActionBar } from "@/components/layout/page-action-bar";
import { cn } from "@/lib/utils/cn";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 md:flex-row md:items-start md:justify-between", className)}>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold md:text-[28px]">{title}</h1>
        {description ? <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <PageActionBar className="md:shrink-0 md:justify-end">{actions}</PageActionBar> : null}
    </div>
  );
}
