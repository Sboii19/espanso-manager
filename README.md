# Espanso Manager

A modern, clean GUI for managing Espanso text snippets. Built with Tauri 2.0, React, TypeScript, Vite, TailwindCSS, and shadcn/ui — designed to feel like TextExpander.

## Features

- **Sidebar Navigation**: Browse snippet groups mapped directly to Espanso `.yml` match files
- **Searchable Snippets Table**: Instantly filter snippets by trigger, label, or replacement text
- **Detail Editor Pane**: Edit triggers, replacements, labels, and advanced options (word boundaries, case propagation, clipboard mode)
- **Resizable Panels**: Drag to resize the three-pane layout to your preference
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
│   │   ├── SnippetGroups.tsx
│   │   ├── SnippetsTable.tsx
│   │   └── SnippetEditor.tsx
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
| `get_match_files`        | Lists all `.yml`/`.yaml` files in `match/`       |
| `parse_match_file`       | Reads and parses a match file into structured data |
| `save_match_file`        | Writes updated match data back to YAML           |
| `restart_espanso`        | Runs `espanso restart` to reload the daemon      |

## Design Notes

- Clean, minimal interface inspired by TextExpander
- Three-pane layout: Groups → Snippets → Editor
- Resizable via drag handles between panels
- Dark mode ready (Tailwind dark variant classes included)
- Toast notifications for save/restart feedback

## Roadmap Ideas

- [ ] Multi-select + bulk operations
- [ ] Snippet import/export (JSON, CSV)
- [ ] Syntax highlighting in replacement editor
- [ ] Variable editor UI for `vars:`
- [ ] Form snippet builder
- [ ] Dark mode toggle

## License

MIT
