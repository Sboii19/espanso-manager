import { useState, useEffect, useMemo, useRef, ReactNode } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/components/ui/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { SnippetsTable } from "@/components/SnippetsTable";
import { SnippetEditor } from "@/components/SnippetEditor";
import { SettingsDialog } from "@/components/SettingsDialog";
import { EspansoMatch, SaveResult, SnippetLibrary } from "@/types/espanso";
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
import { FolderOpen, RefreshCw, Save, Settings } from "lucide-react";

type LoadedFiles = Omit<SnippetLibrary, "matches">;

function localDate() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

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
  const nextId = useRef(1);
  const { toast } = useToast();

  useEffect(() => {
    loadConfigPath();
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

  const withIds = (matches: EspansoMatch[]): Snippet[] =>
    matches.map((match) => ({ id: nextId.current++, match, autoForceMode: loadedForceModeIsAuto(match) }));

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
      });
      setFiles(loaded);
      setSnippets(withIds(matches));
      setSelectedId(null);
      setSearchQuery("");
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
  const canSave = !!files && !hasProblems && !hasDuplicates && !isSaving;

  const saveSnippets = async () => {
    if (!configPath || !files || !canSave) return;

    setIsSaving(true);
    try {
      const result = await invoke<SaveResult>("save_match_file", {
        configPath,
        matches: snippets.map(({ match, autoForceMode }) => matchForSaving(match, !!autoForceMode)),
        base: files.base,
        mergeFiles: files.merge_files,
        today: localDate(),
      });
      setFiles((current) => current && { ...current, base: result.base, merge_files: [] });
      toast({
        title: "Saved",
        description: result.backup_dir
          ? `All snippets are now in base.yml. Originals backed up to match/${result.backup_dir}/, and ${result.retired.join(", ")} will no longer load.`
          : "base.yml has been saved successfully.",
      });
    } catch (error) {
      toast({
        title: "Save failed",
        description: String(error),
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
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

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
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
          <Button variant="ghost" size="sm" onClick={restartEspanso} disabled={!configPath}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Restart
          </Button>
          {(hasProblems || hasDuplicates) && (
            <span className="text-[11px] text-red-600 dark:text-red-400 px-1">
              {hasProblems ? "Files need fixing by hand" : "Fix duplicate triggers to save"}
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
            title="Settings (⌘,)"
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
                <Button size="sm" onClick={addNewSnippet} disabled={!files}>
                  Add
                </Button>
              </div>

              {files && hasProblems && (
                <Notice tone="error">
                  <p className="font-medium">
                    Saving is off: these match files can't be combined into base.yml
                    automatically. Nothing has been changed. Fix them by hand, then click Reload.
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

              {files && !hasProblems && files.merge_files.length > 0 && (
                <Notice tone="info">
                  Showing snippets from{" "}
                  {[...(files.base ? [files.base] : []), ...files.merge_files]
                    .map((file) => file.name)
                    .join(", ")}
                  . Saving moves them all into base.yml. The original files are copied to
                  match/backup-{localDate()}/ first, then renamed to end in .bak.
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
                    onSelectSnippet={setSelectedId}
                    onDeleteSnippet={deleteSnippet}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm">
                    <FolderOpen className="w-8 h-8 mb-3 opacity-40" />
                    <p>No snippets loaded</p>
                    <p className="text-xs mt-1 opacity-70">Reload them from Settings (⌘,)</p>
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
        canImport={!!files}
        onImport={importFromTextExpander}
        onReload={loadConfigPath}
      />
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
