import { useRef } from "react";
import { EspansoMatch } from "@/types/espanso";
import { triggerText } from "@/lib/triggers";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { CornerDownLeft, X } from "lucide-react";

interface SnippetEditorProps {
  snippet: EspansoMatch;
  /** Duplicate-trigger messages by trigger slot key ("trigger" or "triggers.<index>"). */
  triggerErrors: Record<string, string>;
  onChange: (snippet: EspansoMatch) => void;
}

const invalidInput = "border-red-500/70 focus-visible:ring-red-500/50";

export function SnippetEditor({ snippet, triggerErrors, onChange }: SnippetEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const updateField = (field: string, value: unknown) => {
    onChange({ ...snippet, [field]: value });
  };

  const triggerList = Array.isArray(snippet.triggers) ? snippet.triggers : null;
  const hasRegex = typeof snippet.regex === "string";
  const showSingleTrigger = snippet.trigger !== undefined || (!triggerList && !hasRegex);

  const insertLineBreak = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart ?? (snippet.replace || "").length;
    const end = textarea.selectionEnd ?? start;
    const before = (snippet.replace || "").slice(0, start);
    const after = (snippet.replace || "").slice(end);
    const next = `${before}\n${after}`;
    updateField("replace", next || undefined);
    setTimeout(() => {
      textarea.focus();
      const pos = start + 1;
      textarea.setSelectionRange(pos, pos);
    }, 0);
  };

  return (
    <div className="p-5 space-y-5">
      <div className="space-y-1.5">
        {showSingleTrigger && (
          <>
            <Label htmlFor="trigger">Trigger</Label>
            <Input
              id="trigger"
              value={triggerText(snippet.trigger) ?? ""}
              onChange={(e) => updateField("trigger", e.target.value)}
              placeholder=":trigger:"
              aria-invalid={!!triggerErrors.trigger}
              className={cn("font-mono h-9", triggerErrors.trigger && invalidInput)}
            />
            <TriggerError message={triggerErrors.trigger} />
          </>
        )}
        {triggerList && (
          <>
            <Label>Triggers</Label>
            {triggerList.map((value, index) => {
              const error = triggerErrors[`triggers.${index}`];
              return (
                <div key={index} className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={triggerText(value) ?? ""}
                      onChange={(e) =>
                        updateField(
                          "triggers",
                          triggerList.map((item, i) => (i === index ? e.target.value : item))
                        )
                      }
                      aria-invalid={!!error}
                      className={cn("font-mono h-9", error && invalidInput)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove trigger"
                      disabled={triggerList.length < 2}
                      onClick={() =>
                        updateField(
                          "triggers",
                          triggerList.filter((_, i) => i !== index)
                        )
                      }
                      className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  <TriggerError message={error} />
                </div>
              );
            })}
          </>
        )}
        {hasRegex && (
          <>
            <Label htmlFor="regex">Regex</Label>
            <Input
              id="regex"
              value={snippet.regex}
              onChange={(e) => updateField("regex", e.target.value)}
              className="font-mono h-9"
            />
          </>
        )}
        <p className="text-[11px] text-muted-foreground">
          Case-sensitive · <span className="font-mono">:post</span> ≠{" "}
          <span className="font-mono">:Post</span>
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="label">Label</Label>
        <Input
          id="label"
          value={snippet.label || ""}
          onChange={(e) => updateField("label", e.target.value || undefined)}
          placeholder="Optional description"
          className="h-9"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="replace">Replacement</Label>
          <button
            type="button"
            onClick={insertLineBreak}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
          >
            <CornerDownLeft className="w-3 h-3" />
            Line break
          </button>
        </div>
        <Textarea
          ref={textareaRef}
          id="replace"
          value={snippet.replace || ""}
          onChange={(e) => updateField("replace", e.target.value || undefined)}
          placeholder="Text to insert..."
          className="min-h-[140px] font-mono text-sm leading-relaxed"
          spellCheck={false}
          autoComplete="off"
          onPaste={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.stopPropagation();
          }}
        />
      </div>

      <Separator className="bg-border/60" />

      <div className="space-y-3">
        <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Options
        </div>

        <OptionRow
          title="Word boundary"
          description="Only expand at word edges"
          checked={snippet.word || false}
          onCheckedChange={(checked) => updateField("word", checked || undefined)}
        />
        <OptionRow
          title="Propagate case"
          description="Ignore case on match; mirror typed casing"
          checked={snippet.propagate_case || false}
          onCheckedChange={(checked) =>
            updateField("propagate_case", checked || undefined)
          }
        />
        <OptionRow
          title="Force clipboard"
          description="Always paste via clipboard"
          checked={snippet.force_clipboard || false}
          onCheckedChange={(checked) =>
            updateField("force_clipboard", checked || undefined)
          }
        />
      </div>

      {snippet.vars && snippet.vars.length > 0 && (
        <>
          <Separator className="bg-border/60" />
          <div className="space-y-1">
            <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Variables
            </div>
            <p className="text-xs text-muted-foreground">
              {snippet.vars.length} configured
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function TriggerError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-[12px] leading-snug text-red-600 dark:text-red-400">{message}</p>;
}

function OptionRow({
  title,
  description,
  checked,
  onCheckedChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <div className="text-sm">{title}</div>
        <div className="text-[11px] text-muted-foreground">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}
