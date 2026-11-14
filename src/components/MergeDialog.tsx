import { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SourceFile } from "@/types/espanso";
import { cn } from "@/lib/utils";

export interface DuplicateInFiles {
  trigger: string;
  /** The file of each snippet that uses the trigger. */
  files: string[];
}

interface MergeDialogProps {
  open: boolean;
  /** base.yml first, like the snippet list. */
  files: SourceFile[];
  backupDir: string | null;
  duplicates: DuplicateInFiles[];
  problems: string[];
  merging: boolean;
  error: string | null;
  onMerge: () => void;
  onNotNow: () => void;
}

const BASE_FILE = "base.yml";

export function MergeDialog({
  open,
  files,
  backupDir,
  duplicates,
  problems,
  merging,
  error,
  onMerge,
  onNotNow,
}: MergeDialogProps) {
  const total = files.reduce((sum, file) => sum + file.snippets, 0);
  const retired = files.filter((file) => file.name !== BASE_FILE).map((file) => file.name);
  const hasBase = retired.length < files.length;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !merging && onNotNow()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto gap-5">
        <DialogHeader>
          <DialogTitle>Merge your snippets into one list?</DialogTitle>
          <DialogDescription>
            Espanso Manager keeps every snippet in one file, {BASE_FILE}. Yours are in {files.length} files.
          </DialogDescription>
        </DialogHeader>

        <Section title="Files">
          <div className="rounded-md border border-border divide-y divide-border text-sm">
            {files.map((file) => (
              <div key={file.name} className="flex items-center justify-between gap-4 px-3 py-1.5">
                <span className="font-mono text-[13px] truncate">{file.name}</span>
                <span className="text-muted-foreground shrink-0">{snippetCount(file.snippets)}</span>
              </div>
            ))}
            <div className="flex items-center justify-between gap-4 px-3 py-1.5 font-medium">
              <span>{hasBase ? `All in ${BASE_FILE}` : `All in a new ${BASE_FILE}`}</span>
              <span className="shrink-0">{snippetCount(total)}</span>
            </div>
          </div>
        </Section>

        <Section title="Backup">
          <p>First, all {files.length} files are copied to</p>
          <p className="font-mono text-[12px] break-all rounded-md bg-muted px-2 py-1 my-1.5">{backupDir}</p>
          <p>
            as .bak files, which Espanso doesn't load. Then {listNames(retired)} {retired.length === 1 ? "is" : "are"}{" "}
            renamed to end in .bak, so Espanso stops loading {retired.length === 1 ? "it" : "them"}. Nothing in
            match/packages is touched, and no snippet is left out.
          </p>
        </Section>

        {duplicates.length > 0 && (
          <Section
            title={duplicates.length === 1 ? "1 duplicate trigger" : `${duplicates.length} duplicate triggers`}
            tone="error"
          >
            <ul className="space-y-0.5 max-h-36 overflow-y-auto">
              {duplicates.map(({ trigger, files: where }) => (
                <li key={trigger}>
                  <span className="font-mono">{trigger}</span>
                  <span className="text-muted-foreground"> — {describeWhere(where)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5">
              Merging stops while a trigger is used more than once. Merge into one list opens the combined list so
              you can fix them. Nothing is written until you click Save.
            </p>
          </Section>
        )}

        {problems.length > 0 && (
          <Section title="Can't be combined" tone="error">
            <ul className="list-disc pl-4 space-y-0.5">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
            <p className="mt-1.5">
              Nothing has been changed. Fix these in the files by hand, then reload them from Settings.
            </p>
          </Section>
        )}

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <DialogFooter className="items-center justify-between gap-4">
          <p className="text-[11px] leading-snug text-muted-foreground">
            Not now opens your snippets read-only. Saving stays off until you merge.
          </p>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={onNotNow} disabled={merging}>
              Not now
            </Button>
            <Button size="sm" onClick={onMerge} disabled={merging || problems.length > 0}>
              {merging ? "Merging…" : "Merge into one list"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, tone, children }: { title: string; tone?: "error"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "text-[13px] leading-snug",
        tone === "error" && "rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300"
      )}
    >
      <div
        className={cn(
          "text-[11px] font-medium tracking-wide uppercase mb-1.5",
          tone === "error" ? "text-red-700 dark:text-red-300" : "text-muted-foreground"
        )}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function snippetCount(count: number) {
  return count === 1 ? "1 snippet" : `${count} snippets`;
}

function listNames(names: string[]) {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function describeWhere(files: string[]) {
  if (files.length === 1) return `listed twice on one snippet in ${files[0]}`;
  const counts = new Map<string, number>();
  for (const file of files) counts.set(file, (counts.get(file) ?? 0) + 1);
  return [...counts]
    .map(([file, count]) => (count === 1 ? file : `${file} (${count === 2 ? "twice" : `${count} times`})`))
    .join(", ");
}
