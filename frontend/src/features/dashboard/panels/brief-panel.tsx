"use client";

import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { Skeleton } from "@/components/ui/skeleton";
import type { AiSummaryResponse } from "@/lib/api/schemas";

function Lines({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function BriefPanel({ brief, loading }: { brief?: AiSummaryResponse; loading: boolean }) {
  const summary = brief?.summary_json;
  return (
    <Panel>
      <PanelHeader>
        <h2 className="text-base font-semibold">In short</h2>
      </PanelHeader>
      <PanelBody className="space-y-4">
        {loading ? <Skeleton className="h-28 w-full" /> : null}
        {!loading && !summary ? <p className="text-sm text-muted-foreground">The summary could not be written just now.</p> : null}
        {summary ? (
          <>
            <p className="text-sm font-medium leading-6">{summary.headline}</p>
            <Lines title="What happened" lines={summary.highlights} />
            <Lines title="What to do next" lines={summary.actions} />
            <p className="text-xs text-muted-foreground">
              {brief.fallback_used ? "Made from your figures, not written by AI." : "Written by AI from your figures."}
            </p>
          </>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
