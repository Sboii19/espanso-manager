import type { EspansoMatch } from "@/types/espanso";

export function hasLineBreak(text: unknown): boolean {
  return typeof text === "string" && /[\r\n]/.test(text);
}

/**
 * Espanso types short snippets key by key, so a line break would press Enter and submit forms.
 * Snippets with line breaks are pasted instead. A hand-written `force_mode: keys` is left alone.
 */
export function pastesForLineBreaks(match: EspansoMatch): boolean {
  return hasLineBreak(match.replace) && match.force_mode !== "keys";
}

function forcesClipboard(match: EspansoMatch): boolean {
  return match.force_mode === "clipboard" || match.force_clipboard === true;
}

/**
 * Whether `force_mode: clipboard` on a snippet just read from disk belongs to the app, so it goes
 * away with the line breaks. The file doesn't say who set it; with line breaks, assume the app did.
 */
export function loadedForceModeIsAuto(match: EspansoMatch): boolean {
  return pastesForLineBreaks(match) && match.force_mode === "clipboard" && match.force_clipboard !== true;
}

/** The match as saved: pasted while it has line breaks, and back to normal once they're gone. */
export function matchForSaving(match: EspansoMatch, autoForceMode: boolean): EspansoMatch {
  if (pastesForLineBreaks(match)) {
    return forcesClipboard(match) ? match : { ...match, force_mode: "clipboard" };
  }
  if (autoForceMode && match.force_mode === "clipboard") {
    const rest = { ...match };
    delete rest.force_mode;
    return rest;
  }
  return match;
}

/** The Force clipboard switch is on while line breaks force pasting, and otherwise shows the user's choice. */
export function showsForceClipboard(match: EspansoMatch, autoForceMode: boolean): boolean {
  return (
    pastesForLineBreaks(match) ||
    match.force_clipboard === true ||
    (match.force_mode === "clipboard" && !autoForceMode)
  );
}

/** The match with the Force clipboard switch turned on or off. Replaces the older `force_clipboard`. */
export function withForceClipboard(match: EspansoMatch, on: boolean): EspansoMatch {
  const rest = { ...match };
  delete rest.force_clipboard;
  delete rest.force_mode;
  return on ? { ...rest, force_mode: "clipboard" } : rest;
}
