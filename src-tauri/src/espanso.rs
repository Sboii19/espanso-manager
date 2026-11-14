use dirs::home_dir;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct EspansoMatch {
  pub trigger: String,
  pub replace: Option<String>,
  pub label: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub vars: Option<Vec<serde_yaml::Value>>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub word: Option<bool>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub left_word: Option<bool>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub right_word: Option<bool>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub propagate_case: Option<bool>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub uppercase_style: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub force_clipboard: Option<bool>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub force_mode: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub image_path: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub form: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub form_fields: Option<serde_yaml::Value>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MatchFile {
  pub path: String,
  pub name: String,
  pub matches: Vec<EspansoMatch>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub global_vars: Option<Vec<serde_yaml::Value>>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub filter_title: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub filter_exec: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub filter_os: Option<String>,
}

pub fn get_espanso_path() -> Option<PathBuf> {
  let home = home_dir()?;

  // Check ~/.config/espanso first (common on macOS too)
  let config_path = home.join(".config").join("espanso");
  if config_path.exists() {
    return Some(config_path);
  }

  // macOS default location
  let macos_path = home
    .join("Library")
    .join("Application Support")
    .join("espanso");
  if macos_path.exists() {
    return Some(macos_path);
  }

  None
}

pub fn get_match_files_from_dir(config_path: &Path) -> Result<Vec<String>, String> {
  let match_dir = config_path.join("match");
  if !match_dir.exists() {
    return Err("Match directory not found".to_string());
  }

  let mut files = Vec::new();
  let entries = fs::read_dir(&match_dir).map_err(|e| e.to_string())?;

  for entry in entries {
    let entry = entry.map_err(|e| e.to_string())?;
    let path = entry.path();
    if path.is_file() {
      if let Some(ext) = path.extension() {
        if ext == "yml" || ext == "yaml" {
          if let Some(name) = path.file_name() {
            files.push(name.to_string_lossy().to_string());
          }
        }
      }
    }
  }

  files.sort();
  Ok(files)
}

pub fn parse_match_file_content(content: &str) -> Result<(Vec<EspansoMatch>, Option<Vec<serde_yaml::Value>>, Option<String>, Option<String>, Option<String>), String> {
  let parsed: serde_yaml::Value = serde_yaml::from_str(content).map_err(|e| e.to_string())?;

  let mut matches = Vec::new();
  let mut global_vars = None;
  let mut filter_title = None;
  let mut filter_exec = None;
  let mut filter_os = None;

  if let Some(matches_array) = parsed.get("matches").and_then(|v| v.as_sequence()) {
    for item in matches_array {
      if let Ok(m) = serde_yaml::from_value::<EspansoMatch>(item.clone()) {
        matches.push(m);
      }
    }
  }

  if let Some(vars) = parsed.get("global_vars").and_then(|v| v.as_sequence()) {
    global_vars = Some(vars.clone());
  }

  if let Some(filter) = parsed.get("filter_title").and_then(|v| v.as_str()) {
    filter_title = Some(filter.to_string());
  }
  if let Some(filter) = parsed.get("filter_exec").and_then(|v| v.as_str()) {
    filter_exec = Some(filter.to_string());
  }
  if let Some(filter) = parsed.get("filter_os").and_then(|v| v.as_str()) {
    filter_os = Some(filter.to_string());
  }

  Ok((matches, global_vars, filter_title, filter_exec, filter_os))
}

pub fn save_match_file_content(path: &Path, match_file: &MatchFile) -> Result<(), String> {
  let mut yaml_map = serde_yaml::Mapping::new();

  if let Some(ref vars) = match_file.global_vars {
    yaml_map.insert(
      serde_yaml::Value::String("global_vars".to_string()),
      serde_yaml::Value::Sequence(vars.clone()),
    );
  }

  if let Some(ref filter) = match_file.filter_title {
    yaml_map.insert(
      serde_yaml::Value::String("filter_title".to_string()),
      serde_yaml::Value::String(filter.clone()),
    );
  }
  if let Some(ref filter) = match_file.filter_exec {
    yaml_map.insert(
      serde_yaml::Value::String("filter_exec".to_string()),
      serde_yaml::Value::String(filter.clone()),
    );
  }
  if let Some(ref filter) = match_file.filter_os {
    yaml_map.insert(
      serde_yaml::Value::String("filter_os".to_string()),
      serde_yaml::Value::String(filter.clone()),
    );
  }

  let matches_yaml: Vec<serde_yaml::Value> = match_file
    .matches
    .iter()
    .map(|m| serde_yaml::to_value(m).unwrap())
    .collect();

  yaml_map.insert(
    serde_yaml::Value::String("matches".to_string()),
    serde_yaml::Value::Sequence(matches_yaml),
  );

  let yaml_str = serde_yaml::to_string(&serde_yaml::Value::Mapping(yaml_map)).map_err(|e| e.to_string())?;
  fs::write(path, yaml_str).map_err(|e| e.to_string())?;

  Ok(())
}

pub fn restart_espanso_daemon() -> Result<String, String> {
  // Prefer the macOS app bundle location, fall back to PATH
  let candidates = [
    "/Applications/Espanso.app/Contents/MacOS/espanso",
    "espanso",
  ];

  for bin in candidates {
    if let Ok(output) = Command::new(bin).arg("restart").output() {
      if output.status.success() {
        return Ok(String::from_utf8_lossy(&output.stdout).to_string());
      } else {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
      }
    }
  }

  Err("Could not find espanso binary".to_string())
}
