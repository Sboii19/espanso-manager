import { cn } from "@/lib/utils";
import { FileText } from "lucide-react";

interface SnippetGroupsProps {
  files: string[];
  selectedFile: string | null;
  onSelectFile: (filename: string) => void;
}

export function SnippetGroups({ files, selectedFile, onSelectFile }: SnippetGroupsProps) {
  if (files.length === 0) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        No match files found
      </div>
    );
  }

  return (
    <div className="py-1 px-2 space-y-0.5">
      {files.map((file) => (
        <button
          key={file}
          onClick={() => onSelectFile(file)}
          className={cn(
            "w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left text-sm transition-colors",
            selectedFile === file
              ? "bg-accent text-accent-foreground font-medium"
              : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
          )}
        >
          <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
          <span className="truncate">{file.replace(/\.(yml|yaml)$/i, "")}</span>
        </button>
      ))}
    </div>
  );
}
