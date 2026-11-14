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
  /** Only vivid themes have these. index.css draws them from the `fx-*` classes applyColors sets. */
  effects?: ThemeEffects;
}

export interface ThemeEffects {
  /** The color buttons and switches fade to from the primary color. */
  gradient?: string;
  /** Accents, the selected snippet and focus outlines glow. */
  glow?: boolean;
  /** CSS background images painted behind the whole window. */
  backdrop?: string;
  /** Text fields and dialogs are frosted glass over the backdrop. */
  glass?: boolean;
  /** The whole interface uses a monospace font. */
  mono?: boolean;
  /** Faint scan lines over the window, like an old monitor. */
  scanlines?: boolean;
}

export type ThemeGroup = "light" | "dark" | "vivid";

export function themeGroup(theme: Theme): ThemeGroup {
  return theme.effects ? "vivid" : theme.dark ? "dark" : "light";
}

const EFFECT_CLASSES = ["glow", "gradient", "glass", "mono", "scanlines"] as const;

/** Each color is HSL channels or "#rrggbb". */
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

function theme(id: string, name: string, dark: boolean, c: ThemeColors, effects?: ThemeEffects): Theme {
  const hsl = (color: string) => (color.startsWith("#") ? hexToHsl(color) : color);
  return {
    id,
    name,
    dark,
    colors: {
      background: hsl(c.background),
      foreground: hsl(c.foreground),
      card: hsl(c.card),
      "card-foreground": hsl(c.foreground),
      popover: hsl(c.card),
      "popover-foreground": hsl(c.foreground),
      primary: hsl(c.primary),
      "primary-foreground": hsl(c.primaryForeground),
      secondary: hsl(c.muted),
      "secondary-foreground": hsl(c.foreground),
      muted: hsl(c.muted),
      "muted-foreground": hsl(c.mutedForeground),
      accent: hsl(c.muted),
      "accent-foreground": hsl(c.foreground),
      destructive: hsl(c.destructive),
      "destructive-foreground": hsl(c.destructiveForeground),
      border: hsl(c.border),
      input: hsl(c.input ?? c.border),
      ring: hsl(c.ring),
    },
    effects: effects && { ...effects, gradient: effects.gradient && hsl(effects.gradient) },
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
  theme("latte", "Catppuccin Latte", false, {
    background: "#eff1f5",
    foreground: "#4c4f69",
    card: "#e6e9ef",
    primary: "#8839ef",
    primaryForeground: "#eff1f5",
    muted: "#dce0e8",
    mutedForeground: "#5c5f77",
    border: "#ccd0da",
    input: "#bcc0cc",
    destructive: "#d20f39",
    destructiveForeground: "#eff1f5",
    ring: "#8839ef",
  }),
  theme("tokyo-night", "Tokyo Night", true, {
    background: "#1a1b26",
    foreground: "#c0caf5",
    card: "#16161e",
    primary: "#7aa2f7",
    primaryForeground: "#1a1b26",
    muted: "#24283b",
    mutedForeground: "#8089b3",
    border: "#292e42",
    input: "#3b4261",
    destructive: "#f7768e",
    destructiveForeground: "#1a1b26",
    ring: "#7aa2f7",
  }),
  theme("catppuccin", "Catppuccin", true, {
    background: "#1e1e2e",
    foreground: "#cdd6f4",
    card: "#181825",
    primary: "#cba6f7",
    primaryForeground: "#1e1e2e",
    muted: "#313244",
    mutedForeground: "#a6adc8",
    border: "#313244",
    input: "#45475a",
    destructive: "#f38ba8",
    destructiveForeground: "#1e1e2e",
    ring: "#cba6f7",
  }),
  theme("rose-pine", "Rosé Pine", true, {
    background: "#191724",
    foreground: "#e0def4",
    card: "#1f1d2e",
    primary: "#ebbcba",
    primaryForeground: "#191724",
    muted: "#26233a",
    mutedForeground: "#908caa",
    border: "#26233a",
    input: "#403d52",
    destructive: "#eb6f92",
    destructiveForeground: "#191724",
    ring: "#ebbcba",
  }),
  theme("gruvbox", "Gruvbox", true, {
    background: "#282828",
    foreground: "#ebdbb2",
    card: "#1d2021",
    primary: "#fabd2f",
    primaryForeground: "#282828",
    muted: "#3c3836",
    mutedForeground: "#a89984",
    border: "#3c3836",
    input: "#504945",
    destructive: "#fb4934",
    destructiveForeground: "#1d2021",
    ring: "#fabd2f",
  }),
  theme("one-dark", "One Dark", true, {
    background: "#282c34",
    foreground: "#c8ccd4",
    card: "#21252b",
    primary: "#61afef",
    primaryForeground: "#282c34",
    muted: "#2c313a",
    mutedForeground: "#8b93a1",
    border: "#3a3f4b",
    input: "#4b5263",
    destructive: "#e06c75",
    destructiveForeground: "#1b1d23",
    ring: "#61afef",
  }),
  theme(
    "synthwave",
    "Synthwave",
    true,
    {
      background: "#262335",
      foreground: "#f4eeff",
      card: "#2a2139",
      primary: "#ff7edb",
      primaryForeground: "#241b2f",
      muted: "#34294f",
      mutedForeground: "#b9add4",
      border: "#3b3058",
      input: "#4a3d6b",
      destructive: "#fe4450",
      destructiveForeground: "#1b1726",
      ring: "#36f9f6",
    },
    {
      gradient: "#fede5d",
      glow: true,
      backdrop:
        "radial-gradient(130% 55% at 50% 118%, rgb(255 126 219 / 0.28), transparent 62%), " +
        "radial-gradient(60% 45% at 92% -12%, rgb(54 249 246 / 0.12), transparent 70%)",
    }
  ),
  theme(
    "aurora",
    "Aurora",
    true,
    {
      background: "#070b18",
      foreground: "#e6edf7",
      card: "#0d1326",
      primary: "#5eead4",
      primaryForeground: "#042f2e",
      muted: "#141c33",
      mutedForeground: "#96a3c0",
      border: "#1c2642",
      input: "#26314f",
      destructive: "#fb7185",
      destructiveForeground: "#1a0610",
      ring: "#a78bfa",
    },
    {
      gradient: "#a78bfa",
      glow: true,
      glass: true,
      backdrop:
        "radial-gradient(55% 45% at 12% -5%, rgb(94 234 212 / 0.22), transparent 70%), " +
        "radial-gradient(50% 45% at 88% 0%, rgb(167 139 250 / 0.24), transparent 70%), " +
        "radial-gradient(80% 55% at 50% 115%, rgb(56 189 248 / 0.14), transparent 70%)",
    }
  ),
  theme(
    "terminal",
    "Terminal",
    true,
    {
      background: "#020a04",
      foreground: "#b4f8c4",
      card: "#04120a",
      primary: "#00ff41",
      primaryForeground: "#021006",
      muted: "#0a1f10",
      mutedForeground: "#4fbf6c",
      border: "#10331c",
      input: "#164326",
      destructive: "#ff4d4d",
      destructiveForeground: "#020a04",
      ring: "#00ff41",
    },
    {
      glow: true,
      mono: true,
      scanlines: true,
      backdrop: "radial-gradient(90% 70% at 50% 40%, rgb(0 255 65 / 0.07), transparent 75%)",
    }
  ),
  theme(
    "cyberpunk",
    "Cyberpunk",
    true,
    {
      background: "#0b0b12",
      foreground: "#e8e8f0",
      card: "#12121c",
      primary: "#fcee0a",
      primaryForeground: "#0b0b12",
      muted: "#1a1a27",
      mutedForeground: "#9a9cb3",
      border: "#26263a",
      input: "#303048",
      destructive: "#ff003c",
      destructiveForeground: "#0b0b12",
      ring: "#00f0ff",
    },
    {
      glow: true,
      backdrop:
        "radial-gradient(45% 40% at 0% 0%, rgb(0 240 255 / 0.14), transparent 70%), " +
        "radial-gradient(40% 35% at 100% 100%, rgb(255 0 60 / 0.12), transparent 70%), " +
        "repeating-linear-gradient(135deg, rgb(252 238 10 / 0.025) 0 2px, transparent 2px 16px)",
    }
  ),
  theme(
    "sorbet",
    "Sorbet",
    false,
    {
      background: "#fff7fb",
      foreground: "#3b1d4a",
      card: "#ffffff",
      primary: "#c8338a",
      primaryForeground: "#ffffff",
      muted: "#fbe7f3",
      mutedForeground: "#7a4f8c",
      border: "#f3d3e6",
      input: "#ecc6dd",
      destructive: "#d4183d",
      destructiveForeground: "#ffffff",
      ring: "#8b5cf6",
    },
    {
      gradient: "#7c3aed",
      glow: true,
      glass: true,
      backdrop:
        "radial-gradient(60% 50% at 0% 0%, rgb(255 182 213 / 0.6), transparent 70%), " +
        "radial-gradient(55% 45% at 100% 5%, rgb(196 181 253 / 0.55), transparent 70%), " +
        "radial-gradient(75% 60% at 50% 115%, rgb(165 243 252 / 0.5), transparent 70%)",
    }
  ),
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

/** Sets the page's colors, corner radius and theme effects. Returns the theme it used. */
export function applyColors(appearance: Appearance): Theme {
  const theme = resolveTheme(appearance.theme);
  const effects = theme.effects ?? {};
  const colors = { ...theme.colors };
  if (appearance.accent) {
    colors.primary = colors.ring = hexToHsl(appearance.accent);
    colors["primary-foreground"] = textOn(appearance.accent);
  }

  const root = document.documentElement;
  for (const [name, value] of Object.entries(colors)) {
    root.style.setProperty(`--${name}`, value);
  }
  // A custom accent replaces the gradient with that one color.
  root.style.setProperty("--primary-2", appearance.accent ? colors.primary : effects.gradient ?? colors.primary);
  root.style.setProperty("--backdrop", effects.backdrop ?? "none");
  for (const effect of EFFECT_CLASSES) {
    root.classList.toggle(`fx-${effect}`, !!effects[effect]);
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
