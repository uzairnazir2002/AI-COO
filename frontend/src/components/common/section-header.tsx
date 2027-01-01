"use client";

import { PageHeader } from "@/components/layout/page-header";

export function SectionHeader({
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
    <PageHeader
      title={title}
      description={description}
      actions={actions}
      className={className}
    />
  );
}
