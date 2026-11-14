import { Snippet, triggerSlots } from "@/lib/triggers";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface SnippetsTableProps {
  snippets: Snippet[];
  selectedId: number | null;
  duplicateIds: Set<number>;
  readOnly: boolean;
  onSelectSnippet: (id: number) => void;
  onDeleteSnippet: (id: number) => void;
}

export function SnippetsTable({
  snippets,
  selectedId,
  duplicateIds,
  readOnly,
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
      {snippets.map(({ id, match }) => {
        const triggers = triggerSlots(match).map((slot) => slot.text);
        const triggerLine =
          triggers.length > 0
            ? triggers.join("  ·  ")
            : typeof match.regex === "string"
              ? `regex: ${match.regex}`
              : "";
        const isSelected = selectedId === id;
        const isDuplicate = duplicateIds.has(id);

        return (
          <div
            key={id}
            data-selected={isSelected || undefined}
            onClick={() => onSelectSnippet(id)}
            className={cn(
              "group flex items-start gap-3 mx-2 px-3 py-2.5 rounded-md cursor-pointer transition-colors",
              isDuplicate
                ? cn(
                    "ring-1 ring-inset ring-red-500/60",
                    isSelected ? "bg-red-500/20" : "bg-red-500/10 hover:bg-red-500/15"
                  )
                : isSelected
                  ? "bg-primary/[0.12]"
                  : "hover:bg-accent/40"
            )}
          >
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium truncate">
                {match.label || match.replace || triggerLine}
              </div>
              <div
                className={cn(
                  "font-mono text-[11px] mt-0.5 truncate",
                  isDuplicate ? "text-red-600 dark:text-red-400" : "text-muted-foreground/60"
                )}
              >
                {triggerLine}
              </div>
              {match.label && match.replace && (
                <div className="text-xs text-muted-foreground/70 mt-1 line-clamp-2 whitespace-pre-wrap">
                  {match.replace}
                </div>
              )}
            </div>
            {!readOnly && (
              <Button
                variant="ghost"
                size="icon"
                className="opacity-0 group-hover:opacity-100 h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSnippet(id);
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
