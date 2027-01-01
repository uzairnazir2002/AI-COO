"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

type Action = {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: "default" | "outline" | "ghost";
};

export function EmptyState({
  eyebrow,
  title,
  description,
  actions = [],
  className,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: Action[];
  className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("rounded-2xl border border-dashed border-border bg-card p-6 md:p-8", className)}
    >
      <div>
        {eyebrow ? <p className="mb-1 text-sm text-muted-foreground">{eyebrow}</p> : null}
        <h2 className="max-w-xl text-xl font-semibold text-balance">{title}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
        {actions.length > 0 ? (
          <div className="mt-5 flex flex-wrap gap-3">
            {actions.map((action) =>
              action.href ? (
                <Button key={action.label} asChild variant={action.variant ?? "default"}>
                  <Link href={action.href}>
                    {action.label} <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <Button key={action.label} variant={action.variant ?? "default"} onClick={action.onClick}>
                  {action.label} <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              ),
            )}
          </div>
        ) : null}
      </div>
    </motion.section>
  );
}
