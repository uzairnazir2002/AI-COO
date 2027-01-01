"use client";

import { useMemo, useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { SectionHeader } from "@/components/common/section-header";
import { TabNav } from "@/components/layout/tab-nav";
import { PermissionState } from "@/components/states/permission-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/common/use-toast";
import { canEdit } from "@/lib/auth/rbac";
import {
  uploadWorkforceHrDocument,
  useAcknowledgeWorkforcePolicy,
  useCreateWorkforceChecklistItem,
  useCreateWorkforcePolicy,
  useDeactivateWorkforceHrDocument,
  usePublishWorkforcePolicy,
  useSetWorkforceChecklistDone,
  useWorkforceChecklist,
  useWorkforceDocuments,
  useWorkforceEmployees,
  useWorkforcePolicies,
  useWorkforcePolicyAcks,
} from "@/features/workforce/hooks";
import { formatDate } from "@/lib/utils/format";
import { useAppStore } from "@/store/appStore";

const ALL_EMPLOYEES = "__all__";

export default function WorkforceHrPage() {
  const { toast } = useToast();
  const selectedOrg = useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId));
  const orgId = useAppStore((s) => s.selectedOrgId);
  const role = selectedOrg?.role;
  const canMutate = canEdit(role);

  const [tab, setTab] = useState("policies");
  const [employeeId, setEmployeeId] = useState<string>(ALL_EMPLOYEES);

  const employees = useWorkforceEmployees({ include_inactive: false, limit: 500 });
  const selectedEmployeeId = employeeId === ALL_EMPLOYEES ? undefined : employeeId;

  const policies = useWorkforcePolicies(false);
  const createPolicy = useCreateWorkforcePolicy();
  const publishPolicy = usePublishWorkforcePolicy();
  const ackPolicy = useAcknowledgeWorkforcePolicy();

  const [policyCode, setPolicyCode] = useState("");
  const [policyTitle, setPolicyTitle] = useState("");
  const [policyBody, setPolicyBody] = useState("");
  const [activePolicyId, setActivePolicyId] = useState<string>("");
  const policyAcks = useWorkforcePolicyAcks(activePolicyId);

  const checklist = useWorkforceChecklist({
    employee_id: selectedEmployeeId,
    kind: tab === "onboarding" ? "ONBOARDING" : tab === "offboarding" ? "OFFBOARDING" : undefined,
    include_done: true,
  });
  const createChecklist = useCreateWorkforceChecklistItem();
  const setDone = useSetWorkforceChecklistDone();

  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");

  const documents = useWorkforceDocuments({ employee_id: selectedEmployeeId });
  const deactivateDoc = useDeactivateWorkforceHrDocument();
  const [uploading, setUploading] = useState(false);

  const employeeIndex = useMemo(() => new Map((employees.data ?? []).map((e) => [e.id, e])), [employees.data]);

  if (!orgId) {
    return (
      <EmptyState
        title="Add your business first"
        description="Then you can keep rules and documents here."
        actions={[{ label: "Back to Team", href: "/app/workforce" }]}
      />
    );
  }

  const topError =
    (employees.error as Error | undefined)?.message ||
    (policies.error as Error | undefined)?.message ||
    (checklist.error as Error | undefined)?.message ||
    (documents.error as Error | undefined)?.message ||
    (policyAcks.error as Error | undefined)?.message;
  if (topError) {
    return (
      <ErrorState
        title="This page could not be loaded"
        description={topError}
        onRetry={() => {
          void employees.refetch();
          void policies.refetch();
          void checklist.refetch();
          void documents.refetch();
          void policyAcks.refetch();
        }}
      />
    );
  }

  const loading = employees.isLoading || policies.isLoading;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="HR"
        description="Your rules, documents, and what to do when somebody joins or leaves."
        actions={!canMutate ? <PermissionState message="You can look, but only an owner or editor can change this." /> : undefined}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 md:flex-row md:items-center md:justify-between">
        <div className="grid gap-1">
          <p className="text-sm font-medium">Employee</p>
          <div className="w-full sm:w-[320px] max-w-full">
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger aria-label="Employee" className="h-10"><SelectValue placeholder="All employees" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_EMPLOYEES}>All employees</SelectItem>
                {(employees.data ?? []).map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.first_name} {e.last_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <TabNav
        active={tab}
        onChange={setTab}
        items={[
          { id: "policies", label: "Rules" },
          { id: "onboarding", label: "Joining" },
          { id: "offboarding", label: "Leaving" },
          { id: "documents", label: "Documents" },
        ]}
        ariaLabel="HR admin sections"
      />

      {tab === "policies" ? (
        <div className="grid items-start gap-4 xl:grid-cols-[1fr_420px]">
          <Card>
            <CardHeader><CardTitle>Rules</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {loading ? <Skeleton className="h-28 w-full rounded-xl" /> : null}
              {(policies.data ?? []).length === 0 && !loading ? (
                <p className="text-sm text-muted-foreground">No rules yet.</p>
              ) : (
                <div className="space-y-2">
                  {(policies.data ?? []).map((p) => (
                    <div key={p.id} className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{p.title}</p>
                          <p className="text-xs text-muted-foreground">{p.published_at ? "Published" : "Draft"}, version {p.version} ({p.code})</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => setActivePolicyId(p.id)}>
                            Who read it?
                          </Button>
                          {canMutate && !p.published_at ? (
                            <Button
                              size="sm"
                              onClick={async () => {
                                try {
                                  await publishPolicy.mutateAsync(p.id);
                                  toast({ title: "Published", variant: "success" });
                                } catch (err) {
                                  toast({ title: err instanceof Error ? err.message : "It could not be published", variant: "danger" });
                                }
                              }}
                            >
                              Publish
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-wrap">{p.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle>Add a rule</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Input aria-label="Short code" placeholder="Short code, for example SAFETY" value={policyCode} onChange={(e) => setPolicyCode(e.target.value)} />
                <Input aria-label="Title" placeholder="Title" value={policyTitle} onChange={(e) => setPolicyTitle(e.target.value)} />
                <textarea aria-label="What is the rule?"
                  className="min-h-[140px] w-full rounded-xl border border-border/70 bg-background/40 p-3 text-sm"
                  placeholder="What is the rule?"
                  value={policyBody}
                  onChange={(e) => setPolicyBody(e.target.value)}
                />
                <Button
                  disabled={!canMutate || createPolicy.isPending || !policyCode.trim() || !policyTitle.trim() || !policyBody.trim()}
                  onClick={async () => {
                    try {
                      await createPolicy.mutateAsync({ code: policyCode, title: policyTitle, body: policyBody, publish_now: true });
                      setPolicyCode("");
                      setPolicyTitle("");
                      setPolicyBody("");
                      toast({ title: "Rule added", variant: "success" });
                    } catch (err) {
                      toast({ title: err instanceof Error ? err.message : "It could not be saved", variant: "danger" });
                    }
                  }}
                >
                  Add and publish
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Who has read it</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Press Who read it? beside a rule. To note that somebody read it on paper, choose that employee above.
                </p>
                {!activePolicyId ? (
                  <p className="text-sm text-muted-foreground">No rule chosen.</p>
                ) : policyAcks.isLoading ? (
                  <Skeleton className="h-24 w-full rounded-xl" />
                ) : (
                  <>
                    {selectedEmployeeId && canMutate ? (
                      <Button
                        variant="outline"
                        disabled={ackPolicy.isPending}
                        onClick={async () => {
                          try {
                            await ackPolicy.mutateAsync({ policy_id: activePolicyId, employee_id: selectedEmployeeId });
                            toast({ title: "Saved", variant: "success" });
                          } catch (err) {
                            toast({ title: err instanceof Error ? err.message : "It could not be saved", variant: "danger" });
                          }
                        }}
                      >
                        This employee has read it
                      </Button>
                    ) : (
                      <PermissionState message="Choose an employee above to note that they read it." />
                    )}
                    <div className="space-y-2">
                      {(policyAcks.data ?? []).slice(0, 12).map((a) => {
                        const emp = employeeIndex.get(a.employee_id);
                        return (
                          <div key={a.id} className="rounded-xl border border-border/70 bg-card p-3 text-sm">
                            <p className="font-medium">{emp ? `${emp.first_name} ${emp.last_name}` : a.employee_id}</p>
                            <p className="text-xs text-muted-foreground">Read on {formatDate(a.acknowledged_at)}</p>
                          </div>
                        );
                      })}
                      {(policyAcks.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Nobody yet.</p> : null}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "onboarding" || tab === "offboarding" ? (
        <Card>
          <CardHeader><CardTitle>{tab === "onboarding" ? "When somebody joins" : "When somebody leaves"}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!selectedEmployeeId ? (
              <EmptyState
                title="Choose an employee above"
                description="Each person has their own checklist."
              />
            ) : (
              <>
                <div className="grid gap-2 md:grid-cols-[1fr_180px_auto]">
                  <Input aria-label="What needs to be done?" placeholder="What needs to be done?" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
                  <Input aria-label="Due date" type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
                  <Button
                    disabled={!canMutate || createChecklist.isPending || !taskTitle.trim()}
                    onClick={async () => {
                      try {
                        await createChecklist.mutateAsync({
                          employee_id: selectedEmployeeId,
                          kind: tab === "onboarding" ? "ONBOARDING" : "OFFBOARDING",
                          title: taskTitle,
                          due_date: taskDue || undefined,
                        });
                        setTaskTitle("");
                        setTaskDue("");
                        toast({ title: "Added", variant: "success" });
                      } catch (err) {
                        toast({ title: err instanceof Error ? err.message : "It could not be saved", variant: "danger" });
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>

                {checklist.isLoading ? (
                  <Skeleton className="h-40 w-full rounded-xl" />
                ) : (checklist.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing on the list yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(checklist.data ?? []).map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card p-4">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.due_date ? `Due ${item.due_date} · ` : ""}
                            {item.is_done ? `Done${item.completed_at ? ` on ${formatDate(item.completed_at)}` : ""}` : "Not done yet"}
                          </p>
                        </div>
                        {canMutate ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={setDone.isPending}
                            onClick={async () => {
                              await setDone.mutateAsync({ item_id: item.id, is_done: !item.is_done });
                            }}
                          >
                            {item.is_done ? "Not done" : "Done"}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === "documents" ? (
        <Card>
          <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!selectedEmployeeId ? (
              <EmptyState
                title="Choose an employee above"
                description="Then you can see and add that person's documents, such as a contract."
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    type="file"
                    disabled={!canMutate || uploading}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (!orgId) return;
                      setUploading(true);
                      try {
                        await uploadWorkforceHrDocument(file, { employee_id: selectedEmployeeId });
                        toast({ title: "Document added", variant: "success" });
                      } catch (err) {
                        toast({ title: err instanceof Error ? err.message : "The document could not be added", variant: "danger" });
                      } finally {
                        setUploading(false);
                        e.target.value = "";
                      }
                    }}
                  />
                  {!canMutate ? <PermissionState message="Only an owner or editor can add documents." /> : null}
                </div>

                {documents.isLoading ? (
                  <Skeleton className="h-32 w-full rounded-xl" />
                ) : (documents.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No documents yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(documents.data ?? []).map((doc) => (
                      <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card p-4">
                        <div className="min-w-0">
                          <a className="truncate font-medium underline" href={doc.url} target="_blank" rel="noreferrer">
                            {doc.name}
                          </a>
                          <p className="text-xs text-muted-foreground">{Math.max(1, Math.round(doc.size_bytes / 1024)).toLocaleString()} KB</p>
                        </div>
                        {canMutate ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={deactivateDoc.isPending}
                            onClick={async () => {
                              try {
                                await deactivateDoc.mutateAsync(doc.id);
                                toast({ title: "Document removed from the list", variant: "warning" });
                              } catch (err) {
                                toast({ title: err instanceof Error ? err.message : "It could not be archived", variant: "danger" });
                              }
                            }}
                          >
                            Archive
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

