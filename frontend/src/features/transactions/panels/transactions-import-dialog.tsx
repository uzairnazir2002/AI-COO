import { Upload } from "lucide-react";

import { WizardStepper } from "@/components/safety/wizard-stepper";
import { InlineErrorBanner } from "@/components/states/inline-error-banner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { csvFields, type CsvMapping } from "@/features/transactions/services/csv";
import type { ImportMappingProfile } from "@/types/domain";

type PreviewRow = Record<string, string>;

export function TransactionsImportDialog({
  open,
  onOpenChange,
  csvStep,
  onFileSelected,
  csvHeaders,
  selectedProfileId,
  onSelectProfile,
  profiles,
  profileName,
  setProfileName,
  profileShared,
  setProfileShared,
  onDeleteProfile,
  onSaveProfile,
  saveProfilePending,
  deleteProfilePending,
  mapping,
  setMapping,
  requiredMissing,
  selectedProfileExists,
  previewRows,
  csvPreview,
  localDupes,
  csvBusy,
  onPreview,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  csvStep: number;
  onFileSelected: (file: File | null) => Promise<void>;
  csvHeaders: string[];
  selectedProfileId: string;
  onSelectProfile: (value: string) => void;
  profiles: ImportMappingProfile[];
  profileName: string;
  setProfileName: (value: string) => void;
  profileShared: boolean;
  setProfileShared: (value: boolean) => void;
  onDeleteProfile: () => Promise<void>;
  onSaveProfile: () => Promise<void>;
  saveProfilePending: boolean;
  deleteProfilePending: boolean;
  mapping: CsvMapping;
  setMapping: (next: CsvMapping) => void;
  requiredMissing: string[];
  selectedProfileExists: boolean;
  previewRows: PreviewRow[];
  csvPreview: { rows: number; detected_duplicates: number } | null;
  localDupes: number;
  csvBusy: boolean;
  onPreview: () => Promise<void>;
  onConfirm: () => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button id="import" variant="outline">
          <Upload className="mr-2 h-4 w-4" />
          Import a file
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>Import a file</DialogTitle>
          <DialogDescription>A list of income and expenses saved as CSV. Most banks and accounting programs can make one.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <WizardStepper
            currentStep={csvStep}
            steps={[
              { id: "upload", label: "Choose the file" },
              { id: "map", label: "Match the columns" },
              { id: "validate", label: "Check" },
              { id: "commit", label: "Import" },
            ]}
          />
          <div className="rounded-xl border border-border/70 bg-card p-3 text-sm" data-testid="csv-step-status">
            {csvStep === 1 ? (
              <p>Step 1: Choose a CSV file from your computer.</p>
            ) : null}
            {csvStep === 2 ? (
              <p>
                Step 2: Tell us which column holds what.{" "}
                {requiredMissing.length > 0 ? `Still needed: ${requiredMissing.join(", ")}.` : ""}
              </p>
            ) : null}
            {csvStep === 3 ? (
              <p>Step 3: Look at the first rows, then press Check the file. Nothing is saved yet.</p>
            ) : null}
            {csvStep === 4 ? (
              <p>Step 4: The file is fine. Press Import to add the rows.</p>
            ) : null}
          </div>
          <input data-testid="csv-file-input" type="file" accept=".csv" onChange={(event) => void onFileSelected(event.target.files?.[0] ?? null)} />
          {csvHeaders.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
              <div className="space-y-3">
                <div className="rounded-xl border border-border/70 p-3">
                  <p className="text-sm font-medium">Saved column setups</p>
                  <div className="mt-2 grid gap-2 md:grid-cols-[1fr_auto_auto]">
                    <Select
                      value={selectedProfileId || "__none__"}
                      onValueChange={onSelectProfile}
                    >
                      <SelectTrigger aria-label="Use a saved setup"><SelectValue placeholder="Use a saved setup" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {profiles.map((profile) => (
                          <SelectItem key={profile.id} value={profile.id}>
                            {profile.name}{profile.user_id === null ? " (shared)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      disabled={!selectedProfileId || deleteProfilePending}
                      onClick={() => void onDeleteProfile()}
                    >
                      Delete
                    </Button>
                  </div>
                  <div className="mt-2 grid gap-2 md:grid-cols-[1fr_auto_auto]">
                    <Input aria-label="Name, for example My bank"
                      placeholder="Name, for example My bank"
                      value={profileName}
                      onChange={(event) => setProfileName(event.target.value)}
                    />
                    <Select value={profileShared ? "shared" : "personal"} onValueChange={(value) => setProfileShared(value === "shared")}>
                      <SelectTrigger aria-label="Who can use this setup"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="personal">Only for me</SelectItem>
                        <SelectItem value="shared">For everyone</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      disabled={profileName.trim().length === 0 || requiredMissing.length > 0 || saveProfilePending}
                      onClick={() => void onSaveProfile()}
                    >
                      {selectedProfileExists ? "Save changes" : "Save setup"}
                    </Button>
                  </div>
                </div>
                <p className="text-sm font-medium">Which column is what?</p>
                {csvFields.map((field) => (
                  <div key={field.key} className="space-y-1">
                    <p className="text-xs text-muted-foreground">{field.label} {field.required ? "*" : "(optional)"}</p>
                    <Select
                      value={mapping[field.key] || "__none__"}
                      onValueChange={(value) => setMapping({ ...mapping, [field.key]: value === "__none__" ? "" : value })}
                    >
                      <SelectTrigger aria-label={field.label} data-testid={`csv-map-${field.key}`}><SelectValue placeholder={`Choose the ${field.label} column`} /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Not in my file</SelectItem>
                        {csvHeaders.map((header) => <SelectItem key={`${field.key}-${header}`} value={header}>{header}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
                {requiredMissing.length > 0 ? <InlineErrorBanner message={`Choose a column for: ${requiredMissing.join(", ")}`} /> : null}
                <div
                  data-testid="csv-action-footer"
                  className="sticky bottom-0 z-20 -mx-3 mt-2 space-y-2 border-t border-border/70 bg-card px-3 pb-1 pt-3"
                >
                  <div className="flex flex-wrap gap-2">
                    <Button
                      data-testid="csv-preview-button"
                      variant="outline"
                      disabled={requiredMissing.length > 0 || csvBusy}
                      onClick={() => void onPreview()}
                    >
                      Check the file
                    </Button>
                    <Button
                      data-testid="csv-confirm-button"
                      disabled={requiredMissing.length > 0 || csvBusy || !csvPreview}
                      onClick={() => void onConfirm()}
                    >
                      Import
                    </Button>
                  </div>
                  {csvPreview ? <p className="text-sm text-muted-foreground">{csvPreview.rows} rows found. {csvPreview.detected_duplicates} of them are already in your list and will be left out.</p> : null}
                  {localDupes > 0 ? (
                    <p className="text-sm text-muted-foreground">{localDupes} rows appear more than once in this file.</p>
                  ) : null}
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-sm font-medium">First rows</p>
                <div className="max-h-[420px] overflow-auto rounded-2xl border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr>
                        {csvFields.map((field) => <th key={field.key} className="px-2 py-2 text-left">{field.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, idx) => (
                        <tr key={idx} className="border-t">
                          {csvFields.map((field) => <td key={`${idx}-${field.key}`} className="px-2 py-2">{row[field.key]}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
