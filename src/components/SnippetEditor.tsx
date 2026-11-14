import { useRef } from "react";
import { Snippet, triggerText } from "@/lib/triggers";
import { pastesForLineBreaks, showsForceClipboard, withForceClipboard } from "@/lib/lineBreaks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { CornerDownLeft, X } from "lucide-react";

interface SnippetEditorProps {
  snippet: Snippet;
  /** Duplicate-trigger messages by trigger slot key ("trigger" or "triggers.<index>"). */
  triggerErrors: Record<string, string>;
  readOnly: boolean;
  onChange: (snippet: Snippet) => void;
}

const invalidInput = "border-red-500/70 focus-visible:ring-red-500/50";

export function SnippetEditor({ snippet, triggerErrors, readOnly, onChange }: SnippetEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { match } = snippet;

  const updateField = (field: string, value: unknown) => {
    onChange({ ...snippet, match: { ...match, [field]: value } });
  };

  const triggerList = Array.isArray(match.triggers) ? match.triggers : null;
  const hasRegex = typeof match.regex === "string";
  const showSingleTrigger = match.trigger !== undefined || (!triggerList && !hasRegex);
  const pastes = pastesForLineBreaks(match);

  const insertLineBreak = () => {
    const textarea = textareaRef.current;
    if (!textarea || readOnly) return;
    textarea.focus();
    // insertText puts the line break on the textarea's undo stack and reaches React as a normal edit.
    if (document.execCommand("insertText", false, "\n")) return;
    const { selectionStart: start, selectionEnd: end, value } = textarea;
    updateField("replace", `${value.slice(0, start)}\n${value.slice(end)}`);
    setTimeout(() => textarea.setSelectionRange(start + 1, start + 1), 0);
  };

  return (
    <div className="p-5 space-y-5">
      <div className="space-y-1.5">
        {showSingleTrigger && (
          <>
            <Label htmlFor="trigger">Trigger</Label>
            <Input
              id="trigger"
              value={triggerText(match.trigger) ?? ""}
              onChange={(e) => updateField("trigger", e.target.value)}
              readOnly={readOnly}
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
                      readOnly={readOnly}
                      aria-invalid={!!error}
                      className={cn("font-mono h-9", error && invalidInput)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove trigger"
                      disabled={readOnly || triggerList.length < 2}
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
              value={match.regex}
              onChange={(e) => updateField("regex", e.target.value)}
              readOnly={readOnly}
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
          value={match.label || ""}
          onChange={(e) => updateField("label", e.target.value || undefined)}
          readOnly={readOnly}
          placeholder="Optional description"
          className="h-9"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="replace">Replacement</Label>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={insertLineBreak}
            disabled={readOnly}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors disabled:pointer-events-none disabled:opacity-50"
          >
            <CornerDownLeft className="w-3 h-3" />
            Line break
          </button>
        </div>
        <Textarea
          ref={textareaRef}
          id="replace"
          value={match.replace || ""}
          onChange={(e) => updateField("replace", e.target.value || undefined)}
          readOnly={readOnly}
          placeholder="Text to insert..."
          className="min-h-[140px] font-mono text-sm leading-relaxed"
          spellCheck={false}
          autoComplete="off"
          onPaste={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.stopPropagation();
            // Enter also confirms an input-method composition (keyCode 229 in WebKit); leave that alone.
            if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            insertLineBreak();
          }}
        />
        {pastes && (
          <p className="text-[11px] text-muted-foreground">
            Has line breaks: pastes instead of typing, so Enter isn't pressed.
          </p>
        )}
      </div>

      <Separator className="bg-border/60" />

      <div className="space-y-3">
        <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Options
        </div>

        <OptionRow
          title="Word boundary"
          description="Only expand at word edges"
          checked={match.word || false}
          disabled={readOnly}
          onCheckedChange={(checked) => updateField("word", checked || undefined)}
        />
        <OptionRow
          title="Propagate case"
          description="Ignore case on match; mirror typed casing"
          checked={match.propagate_case || false}
          disabled={readOnly}
          onCheckedChange={(checked) =>
            updateField("propagate_case", checked || undefined)
          }
        />
        <OptionRow
          title="Force clipboard"
          description={pastes ? "On while the replacement has line breaks" : "Always paste via clipboard"}
          checked={showsForceClipboard(match, !!snippet.autoForceMode)}
          disabled={readOnly || pastes}
          onCheckedChange={(checked) =>
            onChange({ ...snippet, match: withForceClipboard(match, checked), autoForceMode: false })
          }
        />
      </div>

      {match.vars && match.vars.length > 0 && (
        <>
          <Separator className="bg-border/60" />
          <div className="space-y-1">
            <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Variables
            </div>
            <p className="text-xs text-muted-foreground">
              {match.vars.length} configured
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
  disabled,
  onCheckedChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <div className="text-sm">{title}</div>
        <div className="text-[11px] text-muted-foreground">{description}</div>
      </div>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  );
}
