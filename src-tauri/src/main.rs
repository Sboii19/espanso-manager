// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod espanso;

use commands::{
  get_espanso_config_path, load_snippets, save_match_file, pause_espanso_in_manager, restart_espanso,
  import_csv_snippets, save_support_copy, bug_report_details,
};

fn main() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .invoke_handler(tauri::generate_handler![
      get_espanso_config_path,
      load_snippets,
      save_match_file,
      pause_espanso_in_manager,
      restart_espanso,
      import_csv_snippets,
      save_support_copy,
      bug_report_details
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
