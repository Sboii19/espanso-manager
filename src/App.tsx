import { useState, useEffect } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/components/ui/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { SnippetGroups } from "@/components/SnippetGroups";
import { SnippetsTable } from "@/components/SnippetsTable";
import { SnippetEditor } from "@/components/SnippetEditor";
import { MatchFile, EspansoMatch } from "@/types/espanso";
import { FolderOpen, RefreshCw, Save } from "lucide-react";

function App() {
  const [configPath, setConfigPath] = useState<string | null>(null);
  const [matchFiles, setMatchFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [currentMatchFile, setCurrentMatchFile] = useState<MatchFile | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSnippet, setSelectedSnippet] = useState<EspansoMatch | null>(null);
  const [selectedSnippetIndex, setSelectedSnippetIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadConfigPath();
  }, []);

  const loadConfigPath = async () => {
    try {
      const path = await invoke<string | null>("get_espanso_config_path");
      if (path) {
        setConfigPath(path);
        await loadMatchFiles(path);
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

  const loadMatchFiles = async (path: string) => {
    try {
      const files = await invoke<string[]>("get_match_files", { configPath: path });
      setMatchFiles(files);
    } catch (error) {
      toast({
        title: "Error loading match files",
        description: String(error),
        variant: "destructive",
      });
    }
  };

  const loadMatchFile = async (filename: string) => {
    if (!configPath) return;

    setIsLoading(true);
    try {
      const matchFile = await invoke<MatchFile>("parse_match_file", {
        configPath,
        filename,
      });
      setCurrentMatchFile(matchFile);
      setSelectedFile(filename);
      setSelectedSnippet(null);
      setSelectedSnippetIndex(null);
      setSearchQuery("");
    } catch (error) {
      toast({
        title: "Error loading file",
        description: String(error),
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const saveCurrentFile = async () => {
    if (!currentMatchFile) return;

    try {
      await invoke("save_match_file", { matchFile: currentMatchFile });
      toast({
        title: "Saved",
        description: `${currentMatchFile.name} has been saved successfully.`,
      });
    } catch (error) {
      toast({
        title: "Save failed",
        description: String(error),
        variant: "destructive",
      });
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

      if (!selected || !currentMatchFile) {
        console.log("Early return - no file or no match file loaded");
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

      const newMatches = [...currentMatchFile.matches, ...imported];
      setCurrentMatchFile({ ...currentMatchFile, matches: newMatches });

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

  const filteredSnippets = currentMatchFile?.matches.filter((snippet) => {
    const query = searchQuery.toLowerCase();
    return (
      snippet.trigger.toLowerCase().includes(query) ||
      (snippet.replace && snippet.replace.toLowerCase().includes(query)) ||
      (snippet.label && snippet.label.toLowerCase().includes(query))
    );
  }) || [];

  const updateSnippet = (index: number, updatedSnippet: EspansoMatch) => {
    if (!currentMatchFile) return;

    const newMatches = [...currentMatchFile.matches];
    newMatches[index] = updatedSnippet;

    setCurrentMatchFile({
      ...currentMatchFile,
      matches: newMatches,
    });

    if (selectedSnippetIndex === index) {
      setSelectedSnippet(updatedSnippet);
    }
  };

  const addNewSnippet = () => {
    if (!currentMatchFile) return;

    const newSnippet: EspansoMatch = {
      trigger: ":new:",
      replace: "",
      label: "New snippet",
    };

    const newMatches = [...currentMatchFile.matches, newSnippet];
    setCurrentMatchFile({
      ...currentMatchFile,
      matches: newMatches,
    });

    const newIndex = newMatches.length - 1;
    setSelectedSnippet(newSnippet);
    setSelectedSnippetIndex(newIndex);
  };

  const deleteSnippet = (index: number) => {
    if (!currentMatchFile) return;

    const newMatches = currentMatchFile.matches.filter((_, i) => i !== index);
    setCurrentMatchFile({
      ...currentMatchFile,
      matches: newMatches,
    });

    if (selectedSnippetIndex === index) {
      setSelectedSnippet(null);
      setSelectedSnippetIndex(null);
    } else if (selectedSnippetIndex !== null && selectedSnippetIndex > index) {
      setSelectedSnippetIndex(selectedSnippetIndex - 1);
    }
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
          <Button
            variant="ghost"
            size="sm"
            onClick={importFromTextExpander}
            disabled={!currentMatchFile}
          >
            Import
          </Button>
          <Button variant="ghost" size="sm" onClick={loadConfigPath}>
            <FolderOpen className="w-3.5 h-3.5 mr-1.5" />
            Reload
          </Button>
          <Button variant="ghost" size="sm" onClick={restartEspanso} disabled={!configPath}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Restart
          </Button>
          <Button size="sm" onClick={saveCurrentFile} disabled={!currentMatchFile}>
            <Save className="w-3.5 h-3.5 mr-1.5" />
            Save
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden min-h-0">
        <PanelGroup direction="horizontal">
          <Panel defaultSize={20} minSize={15} maxSize={30}>
            <div className="h-full border-r border-border/80 flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-border/80">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Groups
                </div>
              </div>
              <ScrollArea className="flex-1">
                <SnippetGroups
                  files={matchFiles}
                  selectedFile={selectedFile}
                  onSelectFile={loadMatchFile}
                />
              </ScrollArea>
            </div>
          </Panel>

          <PanelResizeHandle className="w-px bg-border/80 hover:bg-foreground/30 transition-colors" />

          <Panel defaultSize={45} minSize={30}>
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
                <Button size="sm" onClick={addNewSnippet} disabled={!currentMatchFile}>
                  Add
                </Button>
              </div>

              <ScrollArea className="flex-1">
                {isLoading ? (
                  <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                    Loading…
                  </div>
                ) : currentMatchFile ? (
                  <SnippetsTable
                    snippets={filteredSnippets}
                    selectedIndex={selectedSnippetIndex}
                    onSelectSnippet={(snippet, index) => {
                      setSelectedSnippet(snippet);
                      setSelectedSnippetIndex(index);
                    }}
                    onDeleteSnippet={deleteSnippet}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-sm">
                    <FolderOpen className="w-8 h-8 mb-3 opacity-40" />
                    <p>Select a group</p>
                  </div>
                )}
              </ScrollArea>
            </div>
          </Panel>

          <PanelResizeHandle className="w-px bg-border/80 hover:bg-foreground/30 transition-colors" />

          <Panel defaultSize={35} minSize={25}>
            <div className="h-full flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-border/80">
                <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Details
                </div>
              </div>
              <ScrollArea className="flex-1">
                {selectedSnippet !== null && selectedSnippetIndex !== null && currentMatchFile ? (
                  <SnippetEditor
                    snippet={selectedSnippet}
                    onChange={(updated) => updateSnippet(selectedSnippetIndex, updated)}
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

      <Toaster />
    </div>
  );
}

export default App;
