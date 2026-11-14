import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type ColorName =
  | "background"
  | "foreground"
  | "card"
  | "card-foreground"
  | "popover"
  | "popover-foreground"
  | "primary"
  | "primary-foreground"
  | "secondary"
  | "secondary-foreground"
  | "muted"
  | "muted-foreground"
  | "accent"
  | "accent-foreground"
  | "destructive"
  | "destructive-foreground"
  | "border"
  | "input"
  | "ring";

export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  /** HSL channels such as "210 40% 98%", the format index.css and tailwind.config.js use. */
  colors: Record<ColorName, string>;
}

interface ThemeColors {
  background: string;
  foreground: string;
  card: string;
  primary: string;
  primaryForeground: string;
  muted: string;
  mutedForeground: string;
  border: string;
  input?: string;
  destructive: string;
  destructiveForeground: string;
  ring: string;
}

function theme(id: string, name: string, dark: boolean, c: ThemeColors): Theme {
  return {
    id,
    name,
    dark,
    colors: {
      background: c.background,
      foreground: c.foreground,
      card: c.card,
      "card-foreground": c.foreground,
      popover: c.card,
      "popover-foreground": c.foreground,
      primary: c.primary,
      "primary-foreground": c.primaryForeground,
      secondary: c.muted,
      "secondary-foreground": c.foreground,
      muted: c.muted,
      "muted-foreground": c.mutedForeground,
      accent: c.muted,
      "accent-foreground": c.foreground,
      destructive: c.destructive,
      "destructive-foreground": c.destructiveForeground,
      border: c.border,
      input: c.input ?? c.border,
      ring: c.ring,
    },
  };
}

export const THEMES: Theme[] = [
  theme("light", "Light", false, {
    background: "0 0% 100%",
    foreground: "222.2 84% 4.9%",
    card: "0 0% 100%",
    primary: "222.2 47.4% 11.2%",
    primaryForeground: "210 40% 98%",
    muted: "210 40% 96.1%",
    mutedForeground: "215.4 16.3% 46.9%",
    border: "214.3 31.8% 91.4%",
    destructive: "0 84.2% 60.2%",
    destructiveForeground: "210 40% 98%",
    ring: "222.2 84% 4.9%",
  }),
  theme("paper", "Paper", false, {
    background: "40 30% 96%",
    foreground: "28 18% 16%",
    card: "40 33% 98%",
    primary: "24 32% 26%",
    primaryForeground: "40 30% 96%",
    muted: "38 24% 90%",
    mutedForeground: "30 10% 38%",
    border: "36 18% 83%",
    destructive: "0 65% 48%",
    destructiveForeground: "0 0% 100%",
    ring: "24 32% 36%",
  }),
  theme("solarized", "Solarized", false, {
    background: "44 87% 94%",
    foreground: "192 81% 14%",
    card: "44 87% 96%",
    primary: "205 69% 49%",
    primaryForeground: "44 87% 98%",
    muted: "46 42% 88%",
    mutedForeground: "194 14% 40%",
    border: "46 28% 80%",
    destructive: "1 71% 52%",
    destructiveForeground: "44 87% 98%",
    ring: "205 69% 49%",
  }),
  theme("midnight", "Midnight", true, {
    background: "0 0% 0%",
    foreground: "0 0% 98%",
    card: "0 0% 4%",
    primary: "0 0% 98%",
    primaryForeground: "0 0% 9%",
    muted: "0 0% 12%",
    mutedForeground: "0 0% 65%",
    border: "0 0% 15%",
    input: "0 0% 12%",
    destructive: "0 62.8% 30.6%",
    destructiveForeground: "0 0% 98%",
    ring: "0 0% 83.9%",
  }),
  theme("graphite", "Graphite", true, {
    background: "220 6% 11%",
    foreground: "220 10% 92%",
    card: "220 6% 13%",
    primary: "220 10% 92%",
    primaryForeground: "220 6% 11%",
    muted: "220 6% 18%",
    mutedForeground: "220 6% 63%",
    border: "220 6% 21%",
    destructive: "0 60% 42%",
    destructiveForeground: "0 0% 98%",
    ring: "220 8% 70%",
  }),
  theme("nord", "Nord", true, {
    background: "220 16% 22%",
    foreground: "218 27% 92%",
    card: "220 16% 25%",
    primary: "193 43% 67%",
    primaryForeground: "220 16% 18%",
    muted: "222 16% 28%",
    mutedForeground: "219 20% 72%",
    border: "220 17% 32%",
    destructive: "354 42% 50%",
    destructiveForeground: "218 27% 96%",
    ring: "193 43% 67%",
  }),
  theme("dracula", "Dracula", true, {
    background: "231 15% 18%",
    foreground: "60 30% 96%",
    card: "231 15% 21%",
    primary: "265 89% 78%",
    primaryForeground: "231 15% 14%",
    muted: "232 14% 27%",
    mutedForeground: "228 22% 72%",
    border: "232 14% 31%",
    destructive: "0 85% 58%",
    destructiveForeground: "60 30% 96%",
    ring: "265 89% 78%",
  }),
];

export const ACCENTS = [
  { name: "Blue", hex: "#3b82f6" },
  { name: "Violet", hex: "#8b5cf6" },
  { name: "Pink", hex: "#ec4899" },
  { name: "Orange", hex: "#f97316" },
  { name: "Green", hex: "#22c55e" },
  { name: "Teal", hex: "#14b8a6" },
];

export const TEXT_SIZES = [
  { label: "Small", value: 0.9 },
  { label: "Default", value: 1 },
  { label: "Large", value: 1.1 },
  { label: "Larger", value: 1.25 },
];

const RADII = { square: "0.125rem", rounded: "0.5rem", round: "0.875rem" };
export type Corners = keyof typeof RADII;

export const CORNER_OPTIONS: { label: string; value: Corners }[] = [
  { label: "Square", value: "square" },
  { label: "Rounded", value: "rounded" },
  { label: "Round", value: "round" },
];

export interface Appearance {
  /** "system", or the id of one of THEMES. */
  theme: string;
  /** "#rrggbb", or null to use the theme's own color. */
  accent: string | null;
  textSize: number;
  corners: Corners;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "midnight",
  accent: null,
  textSize: 1,
  corners: "rounded",
};

const STORAGE_KEY = "espanso-manager.appearance";

export function loadAppearance(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return {
      theme:
        saved.theme === "system" || THEMES.some((t) => t.id === saved.theme)
          ? saved.theme
          : DEFAULT_APPEARANCE.theme,
      accent: typeof saved.accent === "string" && /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : null,
      textSize: TEXT_SIZES.some((size) => size.value === saved.textSize)
        ? saved.textSize
        : DEFAULT_APPEARANCE.textSize,
      corners: saved.corners in RADII ? saved.corners : DEFAULT_APPEARANCE.corners,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearance(appearance: Appearance) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
}

export function themeById(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_APPEARANCE.theme)!;
}

/** The theme "system" stands for right now. */
export function resolveTheme(choice: string): Theme {
  if (choice !== "system") return themeById(choice);
  return themeById(window.matchMedia("(prefers-color-scheme: dark)").matches ? "midnight" : "light");
}

export function applyAppearance(appearance: Appearance) {
  const theme = applyColors(appearance);
  getCurrentWebview()
    .setZoom(appearance.textSize)
    .catch((error) => console.error("Couldn't set the text size:", error));
  // Match the native title bar to the theme; null lets it follow macOS. Until the window follows
  // macOS again, "system" can still read the appearance a previous theme forced, so resolve again.
  getCurrentWindow()
    .setTheme(appearance.theme === "system" ? null : theme.dark ? "dark" : "light")
    .then(() => {
      if (appearance.theme === "system") applyColors(appearance);
    })
    .catch((error) => console.error("Couldn't set the window theme:", error));
}

/** Sets the page's colors and corner radius. Returns the theme it used. */
export function applyColors(appearance: Appearance): Theme {
  const theme = resolveTheme(appearance.theme);
  const colors = { ...theme.colors };
  if (appearance.accent) {
    colors.primary = colors.ring = hexToHsl(appearance.accent);
    colors["primary-foreground"] = textOn(appearance.accent);
  }

  const root = document.documentElement;
  for (const [name, value] of Object.entries(colors)) {
    root.style.setProperty(`--${name}`, value);
  }
  root.style.setProperty("--radius", RADII[appearance.corners]);
  root.classList.toggle("dark", theme.dark);
  root.style.colorScheme = theme.dark ? "dark" : "light";
  return theme;
}

function hexToRgb(hex: string): number[] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function hexToHsl(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  let hue = 0;
  let saturation = 0;
  if (delta !== 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  return `${Math.round(hue)} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}%`;
}

/** White text on accents dark enough for at least 3:1 contrast, near-black on lighter ones. */
function textOn(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.3 ? "0 0% 9%" : "0 0% 100%";
}
