import { useState, useEffect, useMemo, useRef, ReactNode } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { desktopDir, join } from "@tauri-apps/api/path";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { open as openInBrowser } from "@tauri-apps/plugin-shell";
import { Update, check } from "@tauri-apps/plugin-updater";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/components/ui/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { SnippetsTable } from "@/components/SnippetsTable";
import { SnippetEditor } from "@/components/SnippetEditor";
import { SettingsDialog } from "@/components/SettingsDialog";
import { MergeDialog } from "@/components/MergeDialog";
import { BugReportDetails, EspansoMatch, SaveResult, SnippetLibrary, SourceFile } from "@/types/espanso";
import { Snippet, describeSnippet, findDuplicateTriggers, triggerSlots } from "@/lib/triggers";
import { loadedForceModeIsAuto, matchForSaving } from "@/lib/lineBreaks";
import {
  Appearance,
  applyAppearance,
  applyColors,
  loadAppearance,
  saveAppearance,
} from "@/lib/appearance";
import { cn } from "@/lib/utils";
import { Download, FolderOpen, RefreshCw, Save, Settings } from "lucide-react";

type LoadedFiles = Omit<SnippetLibrary, "matches">;

const SETTINGS_SHORTCUT = navigator.userAgent.includes("Mac") ? "⌘," : "Ctrl+,";
const REPO_URL = "https://github.com/Sboii19/espanso-manager";

function localDate() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function sourceFiles(files: LoadedFiles): SourceFile[] {
  return [...(files.base ? [files.base] : []), ...files.merge_files];
}

/** Snippets spread over several match files are read-only until they're merged into base.yml. */
function isSpreadOut(files: LoadedFiles) {
  return files.merge_files.length > 0 && sourceFiles(files).length > 1;
}

// The merge screen opens by itself only the first time a config folder needs it.
const mergeScreenKey = (configPath: string) => `espanso-manager.merge-screen-shown.${configPath}`;

function App() {
  const [configPath, setConfigPath] = useState<string | null>(null);
  const [files, setFiles] = useState<LoadedFiles | null>(null);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [appearance, setAppearance] = useState(loadAppearance);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mergeScreenOpen, setMergeScreenOpen] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  /** The user chose to merge, but duplicate triggers have to be fixed first. Saving then merges. */
  const [mergeOnSave, setMergeOnSave] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [update, setUpdate] = useState<Update | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const nextId = useRef(1);
  const { toast } = useToast();

  useEffect(() => {
    loadConfigPath();
    getVersion().then(setAppVersion);
    findUpdate(true);
  }, []);

  useEffect(() => {
    if (appearance.theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const followSystem = () => applyColors(appearance);
    media.addEventListener("change", followSystem);
    return () => media.removeEventListener("change", followSystem);
  }, [appearance]);

  useEffect(() => {
    const openSettings = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ",") {
        event.preventDefault();
        setSettingsOpen(true);
      }
    };
    window.addEventListener("keydown", openSettings);
    return () => window.removeEventListener("keydown", openSettings);
  }, []);

  const changeAppearance = (next: Appearance) => {
    setAppearance(next);
    saveAppearance(next);
    applyAppearance(next);
  };

  /** `sources` are the files the matches were read from, in order. */
  const withIds = (matches: EspansoMatch[], sources: SourceFile[] = []): Snippet[] => {
    const fileOf = sources.flatMap((file) => Array<string>(file.snippets).fill(file.name));
    return matches.map((match, index) => ({
      id: nextId.current++,
      match,
      file: fileOf[index],
      autoForceMode: loadedForceModeIsAuto(match),
    }));
  };

  const loadConfigPath = async () => {
    try {
      const path = await invoke<string | null>("get_espanso_config_path");
      if (path) {
        setConfigPath(path);
        pauseEspansoInThisWindow(path);
        await loadSnippets(path);
      } else {
        toast({
          title: "Espanso not found",
          description: "Could not find Espanso configuration directory. Make sure Espanso is installed and has been launched at least once.",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: String(error),
        variant: "destructive",
      });
    }
  };

  const pauseEspansoInThisWindow = async (path: string) => {
    try {
      const created = await invoke<boolean>("pause_espanso_in_manager", { configPath: path });
      if (created) {
        toast({
          title: "Triggers won't expand in this window",
          description:
            "Espanso now pauses while Espanso Manager is focused, so you can type triggers here. It still works in every other app.",
        });
      }
    } catch (error) {
      toast({
        title: "Couldn't pause Espanso in this window",
        description: String(error),
        variant: "destructive",
      });
    }
  };

  const loadSnippets = async (path: string) => {
    setIsLoading(true);
    try {
      const { matches, ...loaded } = await invoke<SnippetLibrary>("load_snippets", {
        configPath: path,
        today: localDate(),
      });
      setFiles(loaded);
      setSnippets(withIds(matches, sourceFiles(loaded)));
      setSelectedId(null);
      setSearchQuery("");
      setMergeOnSave(false);
      setMergeError(null);
      setMergeScreenOpen(isSpreadOut(loaded) && localStorage.getItem(mergeScreenKey(path)) === null);
    } catch (error) {
      toast({
        title: "Error loading snippets",
        description: String(error),
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const duplicates = useMemo(() => findDuplicateTriggers(snippets), [snippets]);
  const hasProblems = !!files && files.problems.length > 0;
  const hasDuplicates = duplicates.groups.length > 0;
  const readOnly = !!files && isSpreadOut(files) && !mergeOnSave;
  const canSave = !!files && !hasProblems && !hasDuplicates && !isSaving && !readOnly;

  /** Writes every snippet to base.yml, merging any other match files in. Returns why it failed. */
  const writeSnippets = async (): Promise<string | null> => {
    if (!configPath || !files) return "No snippets are loaded.";

    setIsSaving(true);
    try {
      const result = await invoke<SaveResult>("save_match_file", {
        configPath,
        matches: snippets.map(({ match, autoForceMode }) => matchForSaving(match, !!autoForceMode)),
        base: files.base,
        mergeFiles: files.merge_files,
        today: localDate(),
      });
      setFiles((current) => current && { ...current, base: result.base, merge_files: [], merge_backup: null });
      setMergeOnSave(false);
      toast({
        title: result.backup_dir ? "Merged into base.yml" : "Saved",
        description: result.backup_dir
          ? `All snippets are now in base.yml. The original files are backed up in match/${result.backup_dir}/, and the merged files now end in .bak so Espanso doesn't load them twice.`
          : "base.yml has been saved successfully.",
      });
      return null;
    } catch (error) {
      return String(error);
    } finally {
      setIsSaving(false);
    }
  };

  const saveSnippets = async () => {
    if (!canSave) return;
    const error = await writeSnippets();
    if (error) {
      toast({ title: "Save failed", description: error, variant: "destructive" });
    }
  };

  const closeMergeScreen = () => {
    if (configPath) localStorage.setItem(mergeScreenKey(configPath), "shown");
    setMergeScreenOpen(false);
    setMergeError(null);
  };

  const mergeNow = async () => {
    if (hasDuplicates) {
      setMergeOnSave(true);
      closeMergeScreen();
      return;
    }
    const error = await writeSnippets();
    if (error) {
      setMergeError(error);
    } else {
      closeMergeScreen();
    }
  };

  const restartEspanso = async () => {
    try {
      await invoke("restart_espanso");
      toast({
        title: "Espanso restarted",
        description: "The Espanso daemon has been restarted.",
      });
    } catch (error) {
      toast({
        title: "Restart failed",
        description: String(error),
        variant: "destructive",
      });
    }
  };

  /** `quiet` (the check on launch) says nothing when there's no update or GitHub can't be reached. */
  const findUpdate = async (quiet: boolean) => {
    try {
      const found = await check();
      setUpdate(found);
      if (found && !quiet) {
        await installUpdate(found);
      } else if (!found && !quiet) {
        toast({ title: "Espanso Manager is up to date", description: `You have version ${await getVersion()}.` });
      }
    } catch (error) {
      if (!quiet) toast({ title: "Couldn't check for updates", description: String(error), variant: "destructive" });
    }
  };

  // Restarting discards edits that weren't saved, so it asks first.
  const installUpdate = async (found: Update) => {
    const go = await ask(
      `Espanso Manager restarts to finish updating to ${found.version}. Save first: anything you haven't saved is lost. Your snippets in Espanso stay as they are.`,
      { title: `Update to ${found.version}?`, okLabel: "Update and restart", cancelLabel: "Not now" },
    );
    if (!go) return;
    setIsUpdating(true);
    try {
      await found.downloadAndInstall();
      await relaunch();
    } catch (error) {
      setIsUpdating(false);
      toast({ title: "Update failed", description: String(error), variant: "destructive" });
    }
  };

  /** Opens a filled-in report on GitHub (`.github/ISSUE_TEMPLATE/bug_report.yml`), where the reporter checks it and submits it. */
  const reportBug = async (whatHappened: string, expected: string): Promise<boolean> => {
    try {
      const details = await invoke<BugReportDetails>("bug_report_details", { configPath });
      const fields = new URLSearchParams({
        template: "bug_report.yml",
        title: `[Bug] ${whatHappened.trim().split("\n")[0].slice(0, 80)}`,
        "what-happened": whatHappened.trim().slice(0, 4000),
        expected: expected.trim().slice(0, 2000),
        "app-version": appVersion,
        "espanso-version": `${details.espanso} (${details.running})`,
        computer: details.computer,
        problems: details.problems.length ? details.problems.join("\n") : "None found",
      });
      await openInBrowser(`${REPO_URL}/issues/new?${fields}`);
      toast({
        title: "Your report is open on GitHub",
        description: "Check it over and press Create. Reports are public, so take out anything private first.",
      });
      return true;
    } catch (error) {
      toast({ title: "Couldn't open the bug report", description: String(error), variant: "destructive" });
      return false;
    }
  };

  /** One file with the snippets, Espanso's settings and its log, for someone helping with a snippet that misbehaves. */
  const saveCopyToSend = async () => {
    if (!configPath) return;
    try {
      const dest = await save({
        defaultPath: await join(await desktopDir(), `Espanso report ${localDate()}.txt`),
        filters: [{ name: "Text", extensions: ["txt"] }],
      });
      if (!dest) return;
      await invoke("save_support_copy", { configPath, dest, savedAt: new Date().toLocaleString() });
      toast({
        title: "Copy saved",
        description: `Send ${dest.split(/[\\/]/).pop()} to whoever is helping you. It has your snippets, Espanso's settings and its recent log.`,
      });
    } catch (error) {
      toast({ title: "Couldn't save the copy", description: String(error), variant: "destructive" });
    }
  };

  const importFromTextExpander = async () => {
    console.log("Import button clicked");
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: "TextExpander / CSV",
            extensions: ["csv", "txt"],
          },
        ],
      });
      console.log("Dialog result:", selected);

      if (!selected || !files) {
        console.log("Early return - no file or no snippets loaded");
        return;
      }

      const imported = await invoke<EspansoMatch[]>("import_csv_snippets", {
        path: selected,
      });

      if (imported.length === 0) {
        toast({
          title: "Nothing imported",
          description: "No valid snippets found in the CSV.",
          variant: "destructive",
        });
        return;
      }

      const added = withIds(imported);
      setSnippets((current) => [...current, ...added]);

      toast({
        title: "Import successful",
        description: `Added ${imported.length} snippet(s).`,
      });
    } catch (error) {
      console.error("Import error:", error);
      toast({
        title: "Import failed",
        description: String(error),
        variant: "destructive",
      });
    }
  };

  const query = searchQuery.toLowerCase();
  const filteredSnippets = snippets.filter(({ match }) => {
    if (!query) return true;
    const fields = [...triggerSlots(match).map((slot) => slot.text), match.regex, match.replace, match.label];
    return fields.some((field) => typeof field === "string" && field.toLowerCase().includes(query));
  });

  const selectedSnippet = snippets.find((snippet) => snippet.id === selectedId) ?? null;

  const updateSnippet = (updated: Snippet) => {
    setSnippets((current) => current.map((snippet) => (snippet.id === updated.id ? updated : snippet)));
  };

  const addNewSnippet = () => {
    if (!files) return;

    const [added] = withIds([{ trigger: ":new:", replace: "", label: "New snippet" }]);
    setSnippets((current) => [...current, added]);
    setSelectedId(added.id);
  };

  const deleteSnippet = (id: number) => {
    setSnippets((current) => current.filter((snippet) => snippet.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
    }
  };

  const snippetName = (id: number) => {
    const match = snippets.find((snippet) => snippet.id === id)?.match;
    return (match && describeSnippet(match)) ?? "untitled snippet";
  };

  const snippetFile = (id: number) => snippets.find((snippet) => snippet.id === id)?.file ?? "a new snippet";
  const backupFolderName = files?.merge_backup?.split(/[\\/]/).pop();

  return (
    <div className="h-screen flex flex-col text-foreground">
      <header className="border-b border-border/80 px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="font-semibold tracking-tight shrink-0">Espanso Manager</div>
          {configPath && (
            <div className="text-[11px] text-muted-foreground font-mono truncate opacity-70">
              {configPath}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {update && (
            <Button variant="outline" size="sm" onClick={() => installUpdate(update)} disabled={isUpdating}>
              <Download className="w-3.5 h-3.5 mr-1.5" />
              {isUpdating ? "Updating…" : `Update to ${update.version}`}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={restartEspanso} disabled={!configPath}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Restart
          </Button>
          {(hasProblems || readOnly || hasDuplicates) && (
            <span className="text-[11px] text-red-600 dark:text-red-400 px-1">
              {hasProblems
                ? "Files need fixing by hand"
                : readOnly
                  ? "Read-only until merged"
                  : "Fix duplicate triggers to save"}
            </span>
          )}
          <Button size="sm" onClick={saveSnippets} disabled={!canSave}>
            <Save className="w-3.5 h-3.5 mr-1.5" />
            {isSaving ? "Saving…" : "Save"}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            aria-label="Settings"
            title={`Settings (${SETTINGS_SHORTCUT})`}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings className="w-4 h-4" />
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden min-h-0">
        <PanelGroup direction="horizontal">
          <Panel defaultSize={55} minSize={30}>
            <div className="h-full flex flex-col border-r border-border/80 min-h-0">
              <div className="px-3 py-2.5 border-b border-border/80 flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    placeholder="Search…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8"
                  />
                </div>
                <Button size="sm" onClick={addNewSnippet} disabled={!files || readOnly}>
                  Add
                </Button>
              </div>

              {files && readOnly && (
                <Notice tone="info">
                  <p>
                    Read-only: your snippets are in {sourceFiles(files).length} files (
                    {sourceFiles(files)
                      .map((file) => file.name)
                      .join(", ")}
                    ). Merge them into base.yml to edit and save.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2 h-7 text-xs"
                    onClick={() => setMergeScreenOpen(true)}
                  >
                    Merge into one list…
                  </Button>
                </Notice>
              )}

              {files && hasProblems && (
                <Notice tone="error">
                  <p className="font-medium">
                    Saving is off: these match files can't be combined into base.yml
                    automatically. Nothing has been changed. Fix them by hand, then reload them from
                    Settings ({SETTINGS_SHORTCUT}).
                  </p>
                  <ul className="mt-1 list-disc pl-4 space-y-0.5">
                    {files.problems.map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </Notice>
              )}

              {hasDuplicates && (
                <Notice tone="error">
                  <p className="font-medium">
                    {duplicates.groups.length === 1
                      ? "1 trigger is used more than once."
                      : `${duplicates.groups.length} triggers are used more than once.`}{" "}
                    Saving is off until each trigger is used once.
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {duplicates.groups.map(({ trigger, ids }) => (
                      <li key={trigger}>
                        <span className="font-mono">{trigger}</span>
                        {" — "}
                        {ids.map((id, i) => (
                          <span key={id}>
                            {i > 0 && ", "}
                            <button
                              type="button"
                              onClick={() => setSelectedId(id)}
                              className="underline-offset-2 hover:underline"
                            >
                              {snippetName(id)}
                            </button>
                          </span>
                        ))}
                      </li>
                    ))}
                  </ul>
                </Notice>
              )}

              {files && !readOnly && !hasProblems && files.merge_files.length > 0 && (
                <Notice tone="info">
                  Showing snippets from{" "}
                  {sourceFiles(files)
                    .map((file) => file.name)
                    .join(", ")}
                  . Saving moves them all into base.yml. The original files are copied to
                  match/{backupFolderName}/ first, then renamed to end in .bak.
                </Notice>
              )}

              <ScrollArea className="flex-1">
                {isLoading ? (
                  <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                    Loading…
                  </div>
                ) : files ? (
                  <SnippetsTable
                    snippets={filteredSnippets}
                    selectedId={selectedId}
                    duplicateIds={duplicates.ids}
                    readOnly={readOnly}
                    onSelectSnippet={setSelectedId}
                    onDeleteSnippet={deleteSnippet}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm">
                    <FolderOpen className="w-8 h-8 mb-3 opacity-40" />
                    <p>No snippets loaded</p>
                    <p className="text-xs mt-1 opacity-70">Reload them from Settings ({SETTINGS_SHORTCUT})</p>
                  </div>
                )}
              </ScrollArea>
            </div>
          </Panel>

          <PanelResizeHandle className="w-px bg-border/80 hover:bg-foreground/30 transition-colors" />

          <Panel defaultSize={45} minSize={25}>
            <div className="h-full flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-border/80">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Details
                </div>
              </div>
              <ScrollArea className="flex-1">
                {selectedSnippet ? (
                  <SnippetEditor
                    snippet={selectedSnippet}
                    triggerErrors={duplicates.messages.get(selectedSnippet.id) ?? {}}
                    readOnly={readOnly}
                    onChange={updateSnippet}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm p-8 text-center">
                    <p>Select a snippet</p>
                  </div>
                )}
              </ScrollArea>
            </div>
          </Panel>
        </PanelGroup>
      </div>

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        appearance={appearance}
        onChange={changeAppearance}
        canImport={!!files && !readOnly}
        onImport={importFromTextExpander}
        onReload={loadConfigPath}
        canSaveCopy={!!configPath}
        onSaveCopy={saveCopyToSend}
        version={appVersion}
        onCheckForUpdates={() => findUpdate(false)}
        onReportBug={reportBug}
        onViewReports={() => openInBrowser(`${REPO_URL}/issues?q=is%3Aissue+label%3Abug`)}
      />
      {files && (
        <MergeDialog
          open={mergeScreenOpen}
          files={sourceFiles(files)}
          backupDir={files.merge_backup}
          duplicates={duplicates.groups.map(({ trigger, ids }) => ({ trigger, files: ids.map(snippetFile) }))}
          problems={files.problems}
          merging={isSaving}
          error={mergeError}
          onMerge={mergeNow}
          onNotNow={closeMergeScreen}
        />
      )}
      <Toaster />
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "mx-3 mt-3 rounded-md border px-3 py-2 text-[12px] leading-snug max-h-40 overflow-y-auto",
        tone === "error"
          ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          : "border-border/80 bg-accent/40 text-muted-foreground"
      )}
    >
      {children}
    </div>
  );
}

export default App;
