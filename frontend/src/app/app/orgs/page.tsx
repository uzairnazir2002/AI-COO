"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { SectionHeader } from "@/components/common/section-header";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { InlineErrorBanner } from "@/components/states/inline-error-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { useCreateOrg } from "@/features/orgs/hooks";
import { roleLabel } from "@/lib/ux/labels";
import { useAppStore } from "@/store/appStore";

export default function OrgsPage() {
  const router = useRouter();
  const createOrg = useCreateOrg();
  const orgs = useAppStore((s) => s.orgs);
  const setSelectedOrgId = useAppStore((s) => s.setSelectedOrgId);
  const [name, setName] = useState("");

  async function add(event: FormEvent) {
    event.preventDefault();
    try {
      const created = await createOrg.mutateAsync(name.trim());
      setSelectedOrgId(created.org_id);
      router.push("/app/onboarding");
    } catch {
      // The reason is shown under the field.
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <SectionHeader
        title={orgs.length > 0 ? "Your businesses" : "Add your business"}
        description={orgs.length > 0 ? "Each business has its own money, team and alerts." : "Give it a name to get started. You can change it later."}
      />

      {orgs.length > 0 ? (
        <Panel className="overflow-hidden">
          <ul className="divide-y divide-border">
            {orgs.map((org) => (
              <li key={org.org_id}>
                <button
                  type="button"
                  aria-label={`Open ${org.name}`}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/40"
                  onClick={() => {
                    setSelectedOrgId(org.org_id);
                    router.push("/app/dashboard");
                  }}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{org.name}</span>
                    <span className="block text-sm text-muted-foreground">You are {roleLabel(org.role).toLowerCase()}</span>
                  </span>
                  <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel>
        {orgs.length > 0 ? (
          <PanelHeader>
            <h2 className="text-base font-semibold">Add another business</h2>
          </PanelHeader>
        ) : null}
        <PanelBody>
          <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => void add(event)}>
            <Labeled label="Name of the business" className="flex-1">
              <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Acme LLC" required />
            </Labeled>
            <Button disabled={createOrg.isPending || !name.trim()}>Create</Button>
          </form>
          {createOrg.error ? <InlineErrorBanner className="mt-3" message={(createOrg.error as Error).message} /> : null}
        </PanelBody>
      </Panel>
    </div>
  );
}
