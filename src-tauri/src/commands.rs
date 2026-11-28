use crate::espanso::{self, SaveResult, SnippetLibrary, SourceFile};
use serde_yaml::{Mapping, Value};
use std::path::Path;
use tauri::command;

// Plain commands run on the main thread; `async` keeps the window responsive while espanso runs.
#[command(async)]
pub fn get_espanso_config_path() -> Result<Option<String>, String> {
  match espanso::get_espanso_path() {
    Some(path) => Ok(Some(path.to_string_lossy().to_string())),
    None => Ok(None),
  }
}

/// `today` is the local YYYY-MM-DD date.
#[command]
pub fn load_snippets(config_path: String, today: String) -> Result<SnippetLibrary, String> {
  espanso::load_library(Path::new(&config_path), &today)
}

/// `base` and `merge_files` are what `load_snippets` returned; `today` is the local YYYY-MM-DD date.
#[command]
pub fn save_match_file(
  config_path: String,
  matches: Vec<Value>,
  base: Option<SourceFile>,
  merge_files: Vec<SourceFile>,
  today: String,
) -> Result<SaveResult, String> {
  espanso::save_library(Path::new(&config_path), matches, base.as_ref(), &merge_files, &today)
}

/// Returns whether the config that pauses Espanso in this app had to be created.
#[command]
pub fn pause_espanso_in_manager(config_path: String) -> Result<bool, String> {
  espanso::ensure_manager_config(Path::new(&config_path))
}

#[command(async)]
pub fn restart_espanso() -> Result<String, String> {
  espanso::restart_espanso_daemon()
}

/// The versions and problems a bug report fills in. `config_path` is `None` when Espanso wasn't found.
#[command(async)]
pub fn bug_report_details(config_path: Option<String>) -> espanso::BugReportDetails {
  espanso::bug_report_details(config_path.as_deref().map(Path::new))
}

/// Saves the report from `espanso::support_report` to `dest`, the file the user picked.
/// `saved_at` is the local date and time.
#[command(async)]
pub fn save_support_copy(config_path: String, dest: String, saved_at: String) -> Result<(), String> {
  let report = espanso::support_report(Path::new(&config_path), env!("CARGO_PKG_VERSION"), &saved_at);
  std::fs::write(&dest, report).map_err(|e| format!("Couldn't save {dest}: {e}"))
}

#[command]
pub fn import_csv_snippets(path: String) -> Result<Vec<Value>, String> {
  let mut reader = csv::ReaderBuilder::new()
    .flexible(true)
    .from_path(&path)
    .map_err(|e| e.to_string())?;

  let headers = reader.headers().map_err(|e| e.to_string())?.clone();
  let header_names: Vec<String> = headers.iter().map(|h| h.to_lowercase().trim().to_string()).collect();

  let mut matches = Vec::new();

  for result in reader.records() {
    let record = result.map_err(|e| e.to_string())?;
    let mut trigger = String::new();
    let mut replace = None;
    let mut label = None;

    // Try header-based matching first
    for (i, name) in header_names.iter().enumerate() {
      let value = record.get(i).unwrap_or("").trim();
      if value.is_empty() {
        continue;
      }
      match name.as_str() {
        "trigger" | "abbreviation" | "abbr" | "short" => trigger = value.to_string(),
        "replace" | "expansion" | "plain text" | "plaintext" | "content" | "text" | "snippet" => {
          replace = Some(value.to_string())
        }
        "label" | "description" | "name" | "title" => label = Some(value.to_string()),
        _ => {}
      }
    }

    // Fallback: if no trigger found, assume first column is trigger, second is replace
    if trigger.is_empty() && record.len() >= 1 {
      if let Some(first) = record.get(0) {
        let v = first.trim();
        if !v.is_empty() {
          trigger = v.to_string();
        }
      }
      if replace.is_none() && record.len() >= 2 {
        if let Some(second) = record.get(1) {
          let v = second.trim();
          if !v.is_empty() {
            replace = Some(v.to_string());
          }
        }
      }
    }

    if !trigger.is_empty() {
      let mut snippet = Mapping::new();
      snippet.insert("trigger".into(), trigger.into());
      if let Some(replace) = replace {
        snippet.insert("replace".into(), replace.into());
      }
      if let Some(label) = label {
        snippet.insert("label".into(), label.into());
      }
      matches.push(Value::Mapping(snippet));
    }
  }

  Ok(matches)
}
