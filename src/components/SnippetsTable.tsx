import { EspansoMatch } from "@/types/espanso";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface SnippetsTableProps {
  snippets: EspansoMatch[];
  selectedIndex: number | null;
  onSelectSnippet: (snippet: EspansoMatch, index: number) => void;
  onDeleteSnippet: (index: number) => void;
}

export function SnippetsTable({
  snippets,
  selectedIndex,
  onSelectSnippet,
  onDeleteSnippet,
}: SnippetsTableProps) {
  if (snippets.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
        No snippets found
      </div>
    );
  }

  return (
    <div className="py-1">
      {snippets.map((snippet, index) => (
        <div
          key={index}
          onClick={() => onSelectSnippet(snippet, index)}
          className={cn(
            "group flex items-start gap-3 mx-2 px-3 py-2.5 rounded-md cursor-pointer transition-colors",
            selectedIndex === index
              ? "bg-accent text-accent-foreground"
              : "hover:bg-accent/40"
          )}
        >
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate">
              {snippet.label || snippet.replace || snippet.trigger}
            </div>
            <div className="font-mono text-[11px] text-muted-foreground/60 mt-0.5 truncate">
              {snippet.trigger}
            </div>
            {snippet.label && snippet.replace && (
              <div className="text-xs text-muted-foreground/70 mt-1 line-clamp-2 whitespace-pre-wrap">
                {snippet.replace}
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="opacity-0 group-hover:opacity-100 h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteSnippet(index);
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ))}
    </div>
  );
}
