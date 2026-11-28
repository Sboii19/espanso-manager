import { ReactNode, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCENTS,
  Appearance,
  CORNER_OPTIONS,
  ColorName,
  DEFAULT_APPEARANCE,
  TEXT_SIZES,
  THEMES,
  Theme,
  ThemeGroup,
  resolveTheme,
  themeById,
  themeGroup,
} from "@/lib/appearance";
import { cn } from "@/lib/utils";
import { Check, Plus } from "lucide-react";

const THEME_GROUPS: { group: ThemeGroup; label: string }[] = [
  { group: "light", label: "Light" },
  { group: "dark", label: "Dark" },
  { group: "vivid", label: "Vivid · glows, gradients and backdrops" },
];

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appearance: Appearance;
  onChange: (appearance: Appearance) => void;
  canImport: boolean;
  onImport: () => void;
  onReload: () => void;
  canSaveCopy: boolean;
  onSaveCopy: () => void;
  version: string;
  onCheckForUpdates: () => void;
  /** Resolves to whether the report opened. */
  onReportBug: (whatHappened: string, expected: string) => Promise<boolean>;
  onViewReports: () => void;
}

export function SettingsDialog({
  open,
  onOpenChange,
  appearance,
  onChange,
  canImport,
  onImport,
  onReload,
  canSaveCopy,
  onSaveCopy,
  version,
  onCheckForUpdates,
  onReportBug,
  onViewReports,
}: SettingsDialogProps) {
  const [whatHappened, setWhatHappened] = useState("");
  const [expected, setExpected] = useState("");
  const [reporting, setReporting] = useState(false);
  const update = (changes: Partial<Appearance>) => onChange({ ...appearance, ...changes });
  const sendReport = async () => {
    setReporting(true);
    const opened = await onReportBug(whatHappened, expected);
    setReporting(false);
    if (opened) {
      setWhatHappened("");
      setExpected("");
      onOpenChange(false);
    }
  };
  const closeAndRun = (action: () => void) => {
    onOpenChange(false);
    action();
  };
  const currentTheme = resolveTheme(appearance.theme);
  const themeAccent = currentTheme.effects?.gradient
    ? `linear-gradient(135deg, hsl(${currentTheme.colors.primary}), hsl(${currentTheme.effects.gradient}))`
    : `hsl(${currentTheme.colors.primary})`;
  const customAccent =
    appearance.accent !== null && !ACCENTS.some((accent) => accent.hex === appearance.accent)
      ? appearance.accent
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[94vh] overflow-y-auto gap-5">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Manage your snippets, check for updates, report a bug, and choose how Espanso Manager looks.</DialogDescription>
        </DialogHeader>

        <Section title="Snippets">
          <div className="rounded-md border border-border divide-y divide-border">
            <ActionRow
              title="Import from TextExpander or CSV"
              description="Adds the snippets in a CSV file to the list. Save to keep them."
              action="Import…"
              disabled={!canImport}
              onClick={() => closeAndRun(onImport)}
            />
            <ActionRow
              title="Reload from disk"
              description="Reads your snippets from Espanso's files again. Unsaved changes are discarded."
              action="Reload"
              onClick={() => closeAndRun(onReload)}
            />
            <ActionRow
              title="Save a copy to send"
              description="Saves your snippets, Espanso's settings and its recent log in one file, for someone helping with a snippet that doesn't expand or types the wrong text."
              action="Save…"
              disabled={!canSaveCopy}
              onClick={() => closeAndRun(onSaveCopy)}
            />
            <ActionRow
              title="Check for updates"
              description={`You have version ${version}. Espanso Manager also checks each time it opens, and shows an Update button at the top when there's a new version.`}
              action="Check"
              onClick={() => closeAndRun(onCheckForUpdates)}
            />
          </div>
        </Section>

        <Section
          title="Report a bug"
          hint="Opens a report on GitHub with your Espanso Manager, Espanso and macOS versions filled in. You need a free GitHub account, and reports are public, so leave out anything private."
        >
          <div className="space-y-2">
            <Textarea
              value={whatHappened}
              onChange={(event) => setWhatHappened(event.target.value)}
              placeholder="What happened? For example: I typed :addr in Gmail and it typed my old address."
              className="min-h-[72px] text-sm"
            />
            <Textarea
              value={expected}
              onChange={(event) => setExpected(event.target.value)}
              placeholder="What did you expect? (optional)"
              className="min-h-[52px] text-sm"
            />
            <div className="flex items-center justify-between gap-3">
              <Button variant="link" size="sm" className="px-0 h-auto text-xs" onClick={onViewReports}>
                See reported bugs
              </Button>
              <Button size="sm" disabled={!whatHappened.trim() || reporting} onClick={sendReport}>
                {reporting ? "Opening…" : "Open report on GitHub"}
              </Button>
            </div>
          </div>
        </Section>

        <Section title="Theme">
          <div className="space-y-3">
            {THEME_GROUPS.map(({ group, label }) => (
              <div key={group} className="space-y-1.5">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="grid grid-cols-5 gap-2.5">
                  {group === "light" && (
                    <ThemeCard
                      name="System"
                      selected={appearance.theme === "system"}
                      onSelect={() => update({ theme: "system" })}
                    >
                      <div className="relative">
                        <ThemePreview theme={themeById("light")} />
                        <div className="absolute inset-0" style={{ clipPath: "inset(0 0 0 50%)" }}>
                          <ThemePreview theme={themeById("midnight")} />
                        </div>
                      </div>
                    </ThemeCard>
                  )}
                  {THEMES.filter((theme) => themeGroup(theme) === group).map((theme) => (
                    <ThemeCard
                      key={theme.id}
                      name={theme.name}
                      selected={appearance.theme === theme.id}
                      onSelect={() => update({ theme: theme.id })}
                    >
                      <ThemePreview theme={theme} />
                    </ThemeCard>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Accent color" hint="Buttons, switches, the selected snippet and focus outlines.">
          <div className="flex flex-wrap items-center gap-2.5">
            <Swatch
              label="Theme color"
              color={themeAccent}
              selected={appearance.accent === null}
              onSelect={() => update({ accent: null })}
            />
            {ACCENTS.map((accent) => (
              <Swatch
                key={accent.hex}
                label={accent.name}
                color={accent.hex}
                selected={appearance.accent === accent.hex}
                onSelect={() => update({ accent: accent.hex })}
              />
            ))}
            <label
              title="Pick any color"
              className={cn(
                "relative h-8 w-8 rounded-full cursor-pointer flex items-center justify-center ring-offset-2 ring-offset-background",
                customAccent ? "ring-2 ring-foreground" : "border border-dashed border-muted-foreground/60"
              )}
              style={customAccent ? { background: customAccent } : undefined}
            >
              {customAccent ? (
                <Check className="w-4 h-4 text-primary-foreground" />
              ) : (
                <Plus className="w-4 h-4 text-muted-foreground" />
              )}
              <input
                type="color"
                aria-label="Custom accent color"
                value={appearance.accent ?? ACCENTS[0].hex}
                onChange={(e) => update({ accent: e.target.value })}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
          </div>
        </Section>

        <div className="grid grid-cols-2 gap-5">
          <Section title="Text size">
            <Segmented
              options={TEXT_SIZES}
              value={appearance.textSize}
              onChange={(textSize) => update({ textSize })}
            />
          </Section>
          <Section title="Corners">
            <Segmented
              options={CORNER_OPTIONS}
              value={appearance.corners}
              onChange={(corners) => update({ corners })}
            />
          </Section>
        </div>

        <DialogFooter className="justify-between">
          <Button variant="ghost" size="sm" onClick={() => onChange(DEFAULT_APPEARANCE)}>
            Reset appearance
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div>
        <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</div>
        {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function ActionRow({
  title,
  description,
  action,
  disabled,
  onClick,
}: {
  title: string;
  description: string;
  action: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2">
      <div className="min-w-0">
        <div className="text-sm">{title}</div>
        <div className="text-xs text-muted-foreground">{description}</div>
      </div>
      <Button variant="outline" size="sm" className="shrink-0" disabled={disabled} onClick={onClick}>
        {action}
      </Button>
    </div>
  );
}

function ThemeCard({
  name,
  selected,
  onSelect,
  children,
}: {
  name: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "rounded-lg border p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-primary ring-1 ring-primary" : "border-border hover:border-muted-foreground/50"
      )}
    >
      {children}
      <div className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-xs">
        <span className={cn("truncate", selected ? "font-medium" : "text-muted-foreground")}>{name}</span>
        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
      </div>
    </button>
  );
}

function ThemePreview({ theme }: { theme: Theme }) {
  const color = (name: ColorName, alpha = 1) => `hsl(${theme.colors[name]} / ${alpha})`;
  const effects = theme.effects ?? {};
  return (
    <div
      className="relative h-14 rounded-md border overflow-hidden flex"
      style={{
        backgroundColor: color("background"),
        backgroundImage: effects.backdrop,
        borderColor: color("border"),
      }}
    >
      <div className="w-1/2 p-1.5 space-y-1 border-r" style={{ borderColor: color("border") }}>
        <div className="h-1.5 w-3/4 rounded-full" style={{ background: color("foreground") }} />
        <div className="h-1.5 w-1/2 rounded-full" style={{ background: color("muted-foreground") }} />
        <div
          className="h-3 rounded-sm"
          style={{
            background: color("accent"),
            boxShadow: effects.glow ? `inset 0 0 0 1px ${color("primary", 0.5)}` : undefined,
          }}
        />
        <div className="h-1.5 w-2/3 rounded-full" style={{ background: color("muted-foreground") }} />
      </div>
      <div className="flex-1 p-1.5 flex flex-col justify-between">
        <div className="h-2.5 rounded-sm border" style={{ borderColor: color("border") }} />
        <div
          className="self-end h-3 w-7 rounded-sm"
          style={{
            background: effects.gradient
              ? `linear-gradient(135deg, ${color("primary")}, hsl(${effects.gradient}))`
              : color("primary"),
            boxShadow: effects.glow ? `0 0 8px ${color("primary", 0.8)}` : undefined,
          }}
        />
      </div>
      {effects.scanlines && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `repeating-linear-gradient(to bottom, ${color("foreground", 0.1)} 0 1px, transparent 1px 3px)`,
          }}
        />
      )}
    </div>
  );
}

function Swatch({
  label,
  color,
  selected,
  onSelect,
}: {
  label: string;
  color: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "h-8 w-8 rounded-full border border-border/60 flex items-center justify-center ring-offset-2 ring-offset-background transition-shadow focus-visible:outline-none",
        selected ? "ring-2 ring-foreground" : "hover:ring-2 hover:ring-muted-foreground/40"
      )}
      style={{ background: color }}
    >
      {selected && <Check className="w-4 h-4 text-primary-foreground" />}
    </button>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border border-border p-0.5 gap-0.5">
      {options.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "px-3 py-1 text-xs rounded-sm transition-colors",
            option.value === value
              ? "bg-accent text-accent-foreground font-medium"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
