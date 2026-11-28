# Espanso Manager

A modern, clean GUI for managing Espanso text snippets. Built with Tauri 2.0, React, TypeScript, Vite, TailwindCSS, and shadcn/ui — designed to feel like TextExpander.

## Features

- **One Snippet List**: Every snippet lives in `match/base.yml`. When `match/` has more than one `.yml`/`.yaml` file, a screen on first launch lists each file with its snippet count, the backup folder, and any duplicate triggers, with **Merge into one list** and **Not now**. Merging copies the files to `match/backup-YYYY-MM-DD/` first (as `.bak` files, so Espanso doesn't load the copies), writes every snippet to `base.yml`, and renames the other files to end in `.bak`. **Not now** opens the list read-only, and nothing can be saved until you merge (from the banner above the list). Duplicate triggers must be fixed before the merge is saved, and files whose settings can't be combined (such as a `filter_title` in only one of them) must be fixed by hand. `match/packages` and `_`-prefixed files are left alone.
- **No Duplicate Triggers**: A trigger used twice (compared after trimming, case-sensitive) is flagged in the editor and the list, and Save stays off until it's fixed. The save command refuses duplicates too.
- **Searchable Snippets Table**: Instantly filter snippets by trigger, label, or replacement text
- **Detail Editor Pane**: Edit triggers (including `triggers:` lists), replacements, labels, and advanced options (word boundaries, case propagation, clipboard mode). Keys the app doesn't edit, and `regex:` snippets, are saved back unchanged.
- **Line Breaks Don't Press Enter**: Enter and Shift+Enter in the Replacement box add a line break at the cursor, like the Line break button. Espanso types short snippets key by key, so a line break would act as Enter and submit forms such as Google search. Saving gives every snippet whose replacement has a line break `force_mode: clipboard`, so Espanso pastes it instead. Remove all the line breaks and it's removed again, unless you turned on Force clipboard yourself (which now writes `force_mode: clipboard` rather than `force_clipboard`). A hand-written `force_mode: keys` is left alone.
- **Resizable Panels**: Drag to resize the two-pane layout to your preference
- **Settings** (gear button or ⌘, / Ctrl+,): Import snippets from TextExpander/CSV, reload them from disk, and change the look: an accent color (presets or any color), text size, corner style, and 18 themes plus System:
  - **Light**: Light, Paper, Solarized, Catppuccin Latte
  - **Dark**: Midnight, Graphite, Nord, Dracula, Tokyo Night, Catppuccin, Rosé Pine, Gruvbox, One Dark
  - **Vivid**: Synthwave (neon glow, sunset backdrop, gradient buttons), Aurora (northern-lights backdrop, frosted glass), Terminal (green phosphor, monospace, scan lines), Cyberpunk (yellow glow, neon stripes), Sorbet (pastel backdrop, frosted glass)

  Appearance choices are saved and applied on the next launch.
- **No Expansion While Editing**: On startup the app adds `config/espanso-manager.yml`, an Espanso app-specific config with `enable: false`, so triggers typed into the editor don't expand. Espanso keeps working in every other app. Set `enable: true` in it to undo; once you've changed the file, the app leaves it alone. (A file still exactly as a pre-1.0 version wrote it is updated, since its filter doesn't match the app's new name, `Espanso Manager.app`.)
- **Native Integration**: Read/write Espanso config, restart the daemon directly from the app

## Tech Stack

| Layer       | Technology                          |
|-------------|-------------------------------------|
| Desktop     | Tauri 2.0 (Rust)                    |
| Frontend    | React 18 + TypeScript + Vite        |
| Styling     | TailwindCSS + shadcn/ui             |
| Layout      | react-resizable-panels              |
| YAML        | serde_yaml (Rust)                   |

## Prerequisites

- [Rust](https://www.rust-lang.org/tools/install) (latest stable)
- [Node.js](https://nodejs.org/) 18+
- [pnpm](https://pnpm.io/) or npm
- Espanso installed. The app asks `espanso path` where Espanso's config folder is. If that can't run, it looks in `~/.config/espanso` and then `~/Library/Application Support/espanso` on macOS (the order Espanso itself uses), `%APPDATA%\espanso` on Windows, and `~/.config/espanso` on Linux.

## Getting Started

### 1. Install dependencies

```bash
cd espanso-manager
npm install
```

### 2. Run in development mode

```bash
npm run tauri dev
```

This starts Vite dev server + Tauri window with hot reload.

### 3. Build for production

```bash
npm run tauri build
```

The packaged app will be in `src-tauri/target/release/bundle/`.

### 4. Publish a release

Set the same version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, commit, then push a tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

`.github/workflows/release.yml` then builds a universal macOS `.dmg` (Apple silicon and Intel) and a signed update with [tauri-action](https://github.com/tauri-apps/tauri-action), and publishes them as a GitHub Release. The app isn't code-signed, so macOS warns the first time it's opened; the release notes say how to open it anyway. From 1.3.0 on, the app reads `latest.json` from the newest release each time it opens and shows an Update button when there's a newer version, so later versions install without that step.

Updates are signed with the private key in the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` repository secrets, and the app only installs updates that match the public key in `tauri.conf.json`. Keep a backup of the private key and its password: without them, installed copies can't be updated, and switching to a new key means everyone has to install by hand again.

## Project Structure

```
espanso-manager/
├── .github/workflows/
│   └── release.yml        # builds and publishes a release when a v* tag is pushed
├── src/                    # React frontend
│   ├── components/
│   │   ├── ui/            # shadcn/ui primitives
│   │   ├── SnippetsTable.tsx
│   │   ├── SnippetEditor.tsx
│   │   ├── MergeDialog.tsx # the merge screen
│   │   └── SettingsDialog.tsx
│   ├── lib/               # trigger helpers, duplicate detection, line-break paste mode
│   ├── types/
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/             # Rust backend
│   ├── src/
│   │   ├── commands.rs   # Tauri command handlers
│   │   ├── espanso.rs    # Espanso config logic
│   │   └── main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
├── tailwind.config.js
└── vite.config.ts
```

## Tauri Commands (Rust ↔ Frontend)

| Command                  | Description                                      |
|--------------------------|--------------------------------------------------|
| `get_espanso_config_path`| Returns the config folder `espanso path` reports, or the first usual folder that exists |
| `load_snippets`          | Reads every match file in `match/` into one list (`base.yml` first), with each file's snippet count and the backup folder a merge would use |
| `save_match_file`        | Writes all snippets to `match/base.yml`; refuses duplicate triggers; on the first save, backs up and retires the other match files |
| `pause_espanso_in_manager` | Creates `config/espanso-manager.yml` if missing, so Espanso is off while this app is focused |
| `restart_espanso`        | Runs `espanso restart` to reload the daemon (on Windows it finds `espanso.exe` or `espanso.cmd` on PATH, or `espansod.exe` in `%LOCALAPPDATA%\Programs\Espanso`) |
| `import_csv_snippets`    | Reads snippets from a TextExpander/CSV export    |
| `save_support_copy`      | Writes the Save a Copy to Send report to the file the user picked |
| `bug_report_details`     | The versions and problems Settings → Report a bug fills into a GitHub issue (`.github/ISSUE_TEMPLATE/bug_report.yml`); no snippet text, since issues are public |

## Design Notes

- Clean, minimal interface inspired by TextExpander
- Two-pane layout: Snippets → Editor
- Resizable via drag handles between panels
- Themes set the shadcn CSS variables (`src/lib/appearance.ts`); vivid themes also turn on `fx-*` classes whose glows, gradients, backdrops and glass are drawn in `src/index.css`
- Toast notifications for save/restart feedback

## Roadmap Ideas

- [ ] Multi-select + bulk operations
- [ ] Snippet import/export (JSON, CSV)
- [ ] Syntax highlighting in replacement editor
- [ ] Variable editor UI for `vars:`
- [ ] Form snippet builder

## License

MIT
