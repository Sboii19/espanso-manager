import { EspansoMatch } from "@/types/espanso";

export interface Snippet {
  id: number;
  match: EspansoMatch;
  /** The match file it was read from. Unset for snippets added in the app. */
  file?: string;
  /** `force_mode: clipboard` is there because of line breaks, so it goes away with them. */
  autoForceMode?: boolean;
}

export interface TriggerSlot {
  /** "trigger", or "triggers.<index>" for an entry of a `triggers:` list. */
  key: string;
  text: string;
}

export interface DuplicateTrigger {
  trigger: string;
  ids: number[];
}

export interface DuplicateReport {
  groups: DuplicateTrigger[];
  ids: Set<number>;
  /** Error message for each snippet id, by trigger slot key. */
  messages: Map<number, Record<string, string>>;
}

// YAML reads a trigger like 123 as a number; Espanso still treats it as text.
export function triggerText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

export function triggerSlots(match: EspansoMatch): TriggerSlot[] {
  const slots: TriggerSlot[] = [];
  const single = triggerText(match.trigger);
  if (single !== null) slots.push({ key: "trigger", text: single });
  if (Array.isArray(match.triggers)) {
    match.triggers.forEach((value, index) => {
      const text = triggerText(value);
      if (text !== null) slots.push({ key: `triggers.${index}`, text });
    });
  }
  return slots;
}

/** The snippet's label, or a one-line preview of what it inserts. */
export function describeSnippet(match: EspansoMatch): string | null {
  const label = typeof match.label === "string" ? match.label.trim() : "";
  if (label) return `“${label}”`;
  const text = [match.replace, match.markdown, match.html].find(
    (value): value is string => typeof value === "string" && value.trim() !== ""
  );
  if (!text) return null;
  const preview = text.trim().replace(/\s+/g, " ");
  return `“${preview.length > 40 ? `${preview.slice(0, 40).trimEnd()}…` : preview}”`;
}

/** Triggers are compared after trimming, and case-sensitively, like the save command does. */
export function findDuplicateTriggers(snippets: Snippet[]): DuplicateReport {
  const uses = new Map<string, { id: number; key: string }[]>();
  for (const { id, match } of snippets) {
    for (const slot of triggerSlots(match)) {
      const trigger = slot.text.trim();
      if (!trigger) continue;
      uses.set(trigger, [...(uses.get(trigger) ?? []), { id, key: slot.key }]);
    }
  }

  const matchById = new Map(snippets.map((snippet) => [snippet.id, snippet.match]));
  const report: DuplicateReport = { groups: [], ids: new Set(), messages: new Map() };
  for (const [trigger, list] of uses) {
    if (list.length < 2) continue;
    const ids = [...new Set(list.map((use) => use.id))];
    report.groups.push({ trigger, ids });

    for (const use of list) {
      const others = ids.filter((id) => id !== use.id);
      const message =
        others.length === 0
          ? "Trigger is listed twice on this snippet."
          : `Trigger already used by ${describeSnippet(matchById.get(others[0])!) ?? "another snippet"}${
              others.length > 1 ? ` and ${others.length - 1} more` : ""
            }.`;
      report.ids.add(use.id);
      report.messages.set(use.id, { ...report.messages.get(use.id), [use.key]: message });
    }
  }
  return report;
}
