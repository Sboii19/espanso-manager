// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod espanso;

use commands::{
  get_espanso_config_path, get_match_files, parse_match_file, save_match_file, restart_espanso,
  import_csv_snippets,
};

fn main() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_shell::init())
    .invoke_handler(tauri::generate_handler![
      get_espanso_config_path,
      get_match_files,
      parse_match_file,
      save_match_file,
      restart_espanso,
      import_csv_snippets
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
