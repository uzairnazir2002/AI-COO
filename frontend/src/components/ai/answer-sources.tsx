"use client";

import Link from "next/link";
import { useState } from "react";

import { CalculationDetails } from "@/components/drawers/calculation-drawer";
import { DetailDrawer } from "@/components/drawers/detail-drawer";
import type { AiChatMessage } from "@/lib/api/schemas";

/** Where an answer's figures come from: each opens the rule and the amounts behind it. */
export function AnswerSources({ sources }: { sources: AiChatMessage["sources"] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const open = openIndex === null ? null : sources[openIndex];
  if (sources.length === 0) return null;
  return (
    <div className="mt-3 border-t border-border/70 pt-2" data-testid="ai-chat-sources">
      <p className="text-xs text-muted-foreground">From your data</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {sources.map((source, index) => (
          <button
            key={`${source.title}-${source.detail}-${index}`}
            type="button"
            className="rounded-lg border border-border/70 px-2 py-1 text-left text-xs hover:bg-muted"
            onClick={() => setOpenIndex(index)}
          >
            <span className="font-medium">{source.title}</span>{" "}
            <span className="text-muted-foreground">{source.detail}</span>
          </button>
        ))}
      </div>
      {open ? (
        <DetailDrawer open onClose={() => setOpenIndex(null)} title={`${open.title}: ${open.detail}`}>
          <CalculationDetails explanation={open.explain} />
          <Link href={open.href} className="mt-4 inline-block text-sm font-medium text-primary underline">
            Open this page
          </Link>
        </DetailDrawer>
      ) : null}
    </div>
  );
}
