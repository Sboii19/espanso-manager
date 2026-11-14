# Espanso Manager

A modern, clean GUI for managing Espanso text snippets. Built with Tauri 2.0, React, TypeScript, Vite, TailwindCSS, and shadcn/ui — designed to feel like TextExpander.

## Features

- **One Snippet List**: Every snippet lives in `match/base.yml`. Other `.yml`/`.yaml` files in `match/` are shown in the same list and moved into `base.yml` on the first save, after copying them and `base.yml` to `match/backup-YYYY-MM-DD/` (as `.bak` files, so Espanso doesn't load the copies) and renaming each moved file to end in `.bak`. `match/packages` and `_`-prefixed files are left alone.
- **No Duplicate Triggers**: A trigger used twice (compared after trimming, case-sensitive) is flagged in the editor and the list, and Save stays off until it's fixed. The save command refuses duplicates too.
- **Searchable Snippets Table**: Instantly filter snippets by trigger, label, or replacement text
- **Detail Editor Pane**: Edit triggers (including `triggers:` lists), replacements, labels, and advanced options (word boundaries, case propagation, clipboard mode). Keys the app doesn't edit, and `regex:` snippets, are saved back unchanged.
- **Line Breaks Don't Press Enter**: Enter and Shift+Enter in the Replacement box add a line break at the cursor, like the Line break button. Espanso types short snippets key by key, so a line break would act as Enter and submit forms such as Google search. Saving gives every snippet whose replacement has a line break `force_mode: clipboard`, so Espanso pastes it instead. Remove all the line breaks and it's removed again, unless you turned on Force clipboard yourself (which now writes `force_mode: clipboard` rather than `force_clipboard`). A hand-written `force_mode: keys` is left alone.
- **Resizable Panels**: Drag to resize the two-pane layout to your preference
- **Settings** (gear button or ⌘,): Import snippets from TextExpander/CSV, reload them from disk, and change the look: 7 themes plus System, an accent color (presets or any color), text size, and corner style. Appearance choices are saved and applied on the next launch.
- **No Expansion While Editing**: On startup the app adds `config/espanso-manager.yml`, an Espanso app-specific config with `enable: false`, so triggers typed into the editor don't expand. Espanso keeps working in every other app. The file is never overwritten; set `enable: true` in it to undo.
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
- Espanso installed and configured at `~/.config/espanso`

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

## Project Structure

```
espanso-manager/
├── src/                    # React frontend
│   ├── components/
│   │   ├── ui/            # shadcn/ui primitives
│   │   ├── SnippetsTable.tsx
│   │   └── SnippetEditor.tsx
│   ├── lib/               # trigger helpers, duplicate detection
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
| `get_espanso_config_path`| Returns `~/.config/espanso` if it exists         |
| `load_snippets`          | Reads every match file in `match/` into one list (`base.yml` first) |
| `save_match_file`        | Writes all snippets to `match/base.yml`; refuses duplicate triggers; on the first save, backs up and retires the other match files |
| `pause_espanso_in_manager` | Creates `config/espanso-manager.yml` if missing, so Espanso is off while this app is focused |
| `restart_espanso`        | Runs `espanso restart` to reload the daemon      |
| `import_csv_snippets`    | Reads snippets from a TextExpander/CSV export    |

## Design Notes

- Clean, minimal interface inspired by TextExpander
- Two-pane layout: Snippets → Editor
- Resizable via drag handles between panels
- Light and dark themes, switched by setting the shadcn CSS variables (`src/lib/appearance.ts`)
- Toast notifications for save/restart feedback

## Roadmap Ideas

- [ ] Multi-select + bulk operations
- [ ] Snippet import/export (JSON, CSV)
- [ ] Syntax highlighting in replacement editor
- [ ] Variable editor UI for `vars:`
- [ ] Form snippet builder

## License

MIT
