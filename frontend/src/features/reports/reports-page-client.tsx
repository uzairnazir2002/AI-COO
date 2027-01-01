"use client";

import { Download, FileText, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { SectionHeader } from "@/components/common/section-header";
import { useToast } from "@/components/common/use-toast";
import { Panel, PanelHeader } from "@/components/layout/panel";
import { SkeletonPanel } from "@/components/states/skeleton-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Labeled } from "@/components/ui/labeled";
import { useJobs } from "@/features/activity/hooks";
import { TeamSummaryPanel } from "@/features/reports/team-summary-panel";
import { fetchReportDownload, useGenerateReport, useReports } from "@/features/reports/hooks";
import { canEdit } from "@/lib/auth/rbac";
import { formatRange } from "@/lib/utils/date-range";
import { formatDate, weekStartISO } from "@/lib/utils/format";
import { useAppStore } from "@/store/appStore";

const unfinished = ["PENDING", "RUNNING", "RETRYING"];

export function ReportsPageClient() {
  const orgId = useAppStore((s) => s.selectedOrgId);
  const locationId = useAppStore((s) => s.selectedLocationId);
  const editable = canEdit(useAppStore((s) => s.orgs.find((o) => o.org_id === s.selectedOrgId)?.role));
  const reports = useReports();
  const generate = useGenerateReport();
  const jobs = useJobs({ task_name: "generate_weekly_report", page: 1, page_size: 5 });
  const toast = useToast();
  const router = useRouter();
  const [weekStart, setWeekStart] = useState(weekStartISO());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);

  const job = jobs.data?.items.find((item) => item.task_id === jobId);
  const making = jobId !== null && (!job || unfinished.includes(job.status));

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("action") !== "generate") return;
    setDialogOpen(true);
    router.replace("/app/reports");
  }, [router]);

  // The report is made in the background. Show it as soon as it is there.
  const { refetch } = reports;
  const { toast: notify } = toast;
  useEffect(() => {
    if (!job || unfinished.includes(job.status)) return;
    setJobId(null);
    if (job.status === "SUCCEEDED") {
      void refetch();
      notify({ title: "Your report is ready", variant: "success" });
    } else {
      notify({ title: "The report could not be made", description: "Please try again.", variant: "danger" });
    }
  }, [job, notify, refetch]);

  async function make() {
    try {
      const result = await generate.mutateAsync(weekStart);
      setDialogOpen(false);
      if (result.report_id) {
        toast.toast({ title: "Your report is ready", variant: "success" });
        void reports.refetch();
      } else {
        setJobId(result.job_id);
        toast.toast({ title: "Your report is being made" });
      }
    } catch (error) {
      toast.toast({ title: "The report could not be made", description: error instanceof Error ? error.message : undefined, variant: "danger" });
    }
  }

  async function download(reportId: string) {
    if (!orgId) return;
    try {
      const { url } = await fetchReportDownload(reportId, orgId, locationId);
      if (!url) throw new Error("The file was not found.");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.toast({ title: "The report could not be opened", description: error instanceof Error ? error.message : undefined, variant: "danger" });
    }
  }

  const items = reports.data?.items ?? [];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports"
        description="One file per week, ready to send to your partner or accountant."
        actions={editable ? <Button onClick={() => setDialogOpen(true)}>Make a report</Button> : null}
      />

      {making ? (
        <p role="status" className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-sm">
          <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
          Your report is being made. You can leave this page.
        </p>
      ) : null}

      {reports.error ? (
        <ErrorState title="The reports could not be loaded" description={(reports.error as Error).message} onRetry={() => void reports.refetch()} />
      ) : reports.isLoading ? (
        <SkeletonPanel rows={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No reports yet"
          description="A weekly report shows the money that came in and went out, the profit and what needs attention."
          actions={editable ? [{ label: "Make a report", onClick: () => setDialogOpen(true) }] : []}
        />
      ) : (
        <Panel>
          <PanelHeader>
            <h2 className="text-base font-semibold">Weekly reports</h2>
          </PanelHeader>
          <ul className="divide-y divide-border">
            {items.map((report) => (
              <li key={report.id} data-testid="report-row" className="flex items-center gap-4 px-5 py-3.5 text-sm">
                <FileText aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{formatRange(report.week_start, report.week_end)}</p>
                  <p className="text-muted-foreground">Made on {formatDate(report.created_at)}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => void download(report.id)}>
                  <Download className="mr-2 h-4 w-4" />
                  Open
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <TeamSummaryPanel />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make a weekly report</DialogTitle>
            <DialogDescription>It covers seven days, starting on the day you choose.</DialogDescription>
          </DialogHeader>
          <Labeled label="First day of the week">
            <Input type="date" value={weekStart} onChange={(event) => setWeekStart(event.target.value)} />
          </Labeled>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button disabled={generate.isPending || !editable || !weekStart} onClick={() => void make()}>
              {generate.isPending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : null}
              Make report
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
