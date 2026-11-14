use crate::espanso::{self, MatchFile, EspansoMatch};
use std::path::PathBuf;
use tauri::command;

#[command]
pub fn get_espanso_config_path() -> Result<Option<String>, String> {
  match espanso::get_espanso_path() {
    Some(path) => Ok(Some(path.to_string_lossy().to_string())),
    None => Ok(None),
  }
}

#[command]
pub fn get_match_files(config_path: String) -> Result<Vec<String>, String> {
  let path = PathBuf::from(config_path);
  espanso::get_match_files_from_dir(&path)
}

#[command]
pub fn parse_match_file(config_path: String, filename: String) -> Result<MatchFile, String> {
  let path = PathBuf::from(&config_path).join("match").join(&filename);
  let content = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
  let (matches, global_vars, filter_title, filter_exec, filter_os) = espanso::parse_match_file_content(&content)?;

  Ok(MatchFile {
    path: path.to_string_lossy().to_string(),
    name: filename,
    matches,
    global_vars,
    filter_title,
    filter_exec,
    filter_os,
  })
}

#[command]
pub fn save_match_file(match_file: MatchFile) -> Result<(), String> {
  let path = PathBuf::from(&match_file.path);
  espanso::save_match_file_content(&path, &match_file)
}

#[command]
pub fn restart_espanso() -> Result<String, String> {
  espanso::restart_espanso_daemon()
}

#[command]
pub fn import_csv_snippets(path: String) -> Result<Vec<EspansoMatch>, String> {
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
      matches.push(EspansoMatch {
        trigger,
        replace,
        label,
        vars: None,
        word: None,
        left_word: None,
        right_word: None,
        propagate_case: None,
        uppercase_style: None,
        force_clipboard: None,
        force_mode: None,
        image_path: None,
        form: None,
        form_fields: None,
      });
    }
  }

  Ok(matches)
}
