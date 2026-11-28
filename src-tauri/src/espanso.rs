use dirs::home_dir;
use serde::{Deserialize, Serialize};
use serde_yaml::{Mapping, Value};
use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, HashMap};
use std::ffi::OsStr;
use std::fs;
use std::hash::Hasher;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// The one match file the app keeps every snippet in.
pub const BASE_FILE: &str = "base.yml";

/// Espanso can only be switched off per app, not per text field, so this app-specific config
/// switches it off while Espanso Manager is focused. On macOS Espanso matches `filter_exec`
/// against the bundle path, `…/Espanso Manager.app`, or the binary itself in a dev build,
/// `…/espanso-manager`. On Windows it's the path of `espanso-manager.exe`.
const MANAGER_CONFIG_FILE: &str = "espanso-manager.yml";
const MANAGER_CONFIG: &str = r#"# Added by Espanso Manager so that triggers typed into its editor don't expand.
# Espanso is switched off only while the Espanso Manager window is focused.
# To let snippets expand there again, change `enable: false` to `enable: true`.
filter_exec: '(?i)espanso[ -]manager(\.app|\.exe)?$'
enable: false
"#;
/// What versions before 1.0 wrote, when the app was still called espanso-manager.app.
const OLD_MANAGER_CONFIG: &str = r#"# Added by Espanso Manager so that triggers typed into its editor don't expand.
# Espanso is switched off only while the Espanso Manager window is focused.
# To let snippets expand there again, change `enable: false` to `enable: true`.
filter_exec: 'espanso-manager(\.app|\.exe)?$'
enable: false
"#;

/// A match file as the app read it. The fingerprint identifies its exact contents.
#[derive(Debug, Serialize, Deserialize)]
pub struct SourceFile {
  pub name: String,
  pub fingerprint: String,
  /// How many snippets were read from it.
  #[serde(default)]
  pub snippets: usize,
}

/// Every snippet in `match/` as one list: base.yml first, then the other files by name.
#[derive(Debug, Serialize)]
pub struct SnippetLibrary {
  pub matches: Vec<Value>,
  /// `None` when base.yml doesn't exist yet.
  pub base: Option<SourceFile>,
  /// Other match files whose snippets are in `matches`. The next save moves them into base.yml.
  pub merge_files: Vec<SourceFile>,
  /// Why the files can't be combined. Saving is refused while there are any.
  pub problems: Vec<String>,
  /// The folder that saving would back the files up to, when there are `merge_files`.
  pub merge_backup: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SaveResult {
  pub base: SourceFile,
  /// Folder name inside `match/`, when files were merged.
  pub backup_dir: Option<String>,
  /// New names of the files that were merged into base.yml.
  pub retired: Vec<String>,
}

/// A match file split into its `matches` list and every other top-level key, in file order.
#[derive(Debug)]
pub struct ParsedMatchFile {
  pub matches: Vec<Value>,
  pub rest: Mapping,
}

/// Espanso's config folder: the one `espanso path` reports, or else the first usual place that exists.
pub fn get_espanso_path() -> Option<PathBuf> {
  reported_config_dir()
    .filter(|dir| dir.is_dir())
    .or_else(|| fallback_config_dir(std::env::consts::OS, home_dir().as_deref(), dirs::config_dir().as_deref()))
}

fn reported_config_dir() -> Option<PathBuf> {
  espanso_programs().iter().find_map(|program| {
    let output = espanso_command(program).arg("path").output().ok()?;
    if !output.status.success() {
      return None;
    }
    config_dir_from_path_output(&String::from_utf8_lossy(&output.stdout))
  })
}

/// Reads the `Config: <folder>` line that `espanso path` prints.
fn config_dir_from_path_output(output: &str) -> Option<PathBuf> {
  output
    .lines()
    .find_map(|line| line.trim().strip_prefix("Config:"))
    .map(str::trim)
    .filter(|dir| !dir.is_empty())
    .map(PathBuf::from)
}

/// Where Espanso keeps its config, for when `espanso path` can't be run. On macOS Espanso uses
/// ~/.config/espanso when it exists, even if ~/Library/Application Support/espanso does too.
/// `app_data` is %APPDATA% on Windows.
fn fallback_config_dir(os: &str, home: Option<&Path>, app_data: Option<&Path>) -> Option<PathBuf> {
  let candidates = match os {
    "windows" => vec![app_data?.join("espanso")],
    "macos" => {
      let home = home?;
      vec![
        home.join(".config").join("espanso"),
        home.join("Library").join("Application Support").join("espanso"),
      ]
    }
    _ => vec![home?.join(".config").join("espanso")],
  };
  candidates.into_iter().find(|dir| dir.is_dir())
}

/// The espanso program, most likely location first. Apps opened from the Finder don't get the
/// shell's PATH, so the usual install locations are listed too.
fn espanso_programs() -> Vec<PathBuf> {
  espanso_programs_for(std::env::consts::OS, home_dir().as_deref(), dirs::data_local_dir().as_deref())
}

/// `local_app_data` is %LOCALAPPDATA% on Windows.
fn espanso_programs_for(os: &str, home: Option<&Path>, local_app_data: Option<&Path>) -> Vec<PathBuf> {
  let mut programs: Vec<PathBuf> = Vec::new();
  match os {
    "macos" => {
      programs.push("/Applications/Espanso.app/Contents/MacOS/espanso".into());
      if let Some(home) = home {
        programs.push(home.join("Applications/Espanso.app/Contents/MacOS/espanso"));
      }
      programs.extend(["espanso", "/opt/homebrew/bin/espanso", "/usr/local/bin/espanso"].map(PathBuf::from));
    }
    "windows" => {
      // `espanso` finds espanso.exe on PATH. Current installers put espanso.cmd on PATH instead,
      // a wrapper for espansod.exe in %LOCALAPPDATA%\Programs\Espanso.
      programs.extend(["espanso", "espanso.cmd"].map(PathBuf::from));
      if let Some(local) = local_app_data {
        let dir = local.join("Programs").join("Espanso");
        programs.extend([dir.join("espanso.exe"), dir.join("espansod.exe")]);
      }
    }
    _ => programs.push("espanso".into()),
  }
  programs
}

fn espanso_command(program: &Path) -> Command {
  let mut command = Command::new(program);
  command.stdin(Stdio::null());
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    // Otherwise each call flashes a console window.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
  }
  command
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
            let name = name.to_string_lossy().to_string();
            // Espanso loads `_` files only through `imports:`, which expect them to stay put.
            if !name.starts_with('_') {
              files.push(name);
            }
          }
        }
      }
    }
  }

  files.sort();
  Ok(files)
}

pub fn parse_match_file_content(content: &str) -> Result<ParsedMatchFile, String> {
  let document = match serde_yaml::from_str::<Value>(content).map_err(|e| e.to_string())? {
    Value::Null => Mapping::new(),
    Value::Mapping(document) => document,
    _ => return Err("expected top-level keys such as `matches:`".to_string()),
  };

  let mut matches = Vec::new();
  let mut rest = Mapping::new();
  for (key, value) in document {
    if key.as_str() != Some("matches") {
      rest.insert(key, value);
      continue;
    }
    match value {
      Value::Null => {}
      Value::Sequence(items) => matches = items,
      _ => return Err("`matches:` isn't a list".to_string()),
    }
  }

  if let Some(position) = matches.iter().position(|m| !m.is_mapping()) {
    return Err(format!("entry {} of `matches:` isn't a snippet", position + 1));
  }

  Ok(ParsedMatchFile { matches, rest })
}

/// Every trigger of a match: `trigger:` and each entry of `triggers:`. A `regex:` isn't a trigger.
pub fn match_triggers(m: &Value) -> Vec<String> {
  let mut triggers: Vec<String> = m.get("trigger").and_then(scalar_text).into_iter().collect();
  if let Some(list) = m.get("triggers").and_then(Value::as_sequence) {
    triggers.extend(list.iter().filter_map(scalar_text));
  }
  triggers
}

// YAML reads a trigger like `123` as a number; Espanso still treats it as text.
fn scalar_text(value: &Value) -> Option<String> {
  match value {
    Value::String(text) => Some(text.clone()),
    Value::Number(number) => Some(number.to_string()),
    Value::Bool(flag) => Some(flag.to_string()),
    _ => None,
  }
}

/// Triggers are compared after trimming, and case-sensitively.
pub fn check_duplicate_triggers(matches: &[Value]) -> Result<(), String> {
  let mut first_use: HashMap<String, usize> = HashMap::new();
  for (index, m) in matches.iter().enumerate() {
    for trigger in match_triggers(m) {
      let trigger = trigger.trim();
      if trigger.is_empty() {
        continue;
      }
      if let Some(&other) = first_use.get(trigger) {
        let reason = if other == index {
          "it's listed twice on the same snippet"
        } else {
          "more than one snippet uses it"
        };
        return Err(format!(
          "Duplicate trigger \"{trigger}\": {reason}. Nothing was saved."
        ));
      }
      first_use.insert(trigger.to_string(), index);
    }
  }
  Ok(())
}

/// `today` is the local YYYY-MM-DD date, for naming the backup folder a save would create.
pub fn load_library(config_path: &Path, today: &str) -> Result<SnippetLibrary, String> {
  let match_dir = config_path.join("match");
  let mut names = get_match_files_from_dir(config_path)?;
  if let Some(position) = names.iter().position(|name| name == BASE_FILE) {
    let base = names.remove(position);
    names.insert(0, base);
  }

  let mut library = SnippetLibrary {
    matches: Vec::new(),
    base: None,
    merge_files: Vec::new(),
    problems: Vec::new(),
    merge_backup: None,
  };
  let mut parsed = Vec::new();

  for name in names {
    let bytes = fs::read(match_dir.join(&name)).map_err(|e| format!("Couldn't read {name}: {e}"))?;
    let snippets = match read_match_file(&bytes) {
      Ok(file) => {
        let count = file.matches.len();
        library.matches.extend(file.matches);
        parsed.push((name.clone(), file.rest));
        count
      }
      Err(e) => {
        library.problems.push(format!("{name} couldn't be read: {e}."));
        0
      }
    };

    let source = SourceFile { fingerprint: fingerprint(&bytes), name, snippets };
    if source.name == BASE_FILE {
      library.base = Some(source);
    } else {
      library.merge_files.push(source);
    }
  }

  if let Err(problems) = merge_top_level(&parsed) {
    library.problems.extend(problems);
  }
  if !library.merge_files.is_empty() {
    library.merge_backup = Some(next_backup_dir(&match_dir, today).to_string_lossy().to_string());
  }
  Ok(library)
}

/// Writes every snippet to base.yml. When `merge_files` isn't empty, first copies them and
/// base.yml into `match/backup-<today>/`, then renames each merged file to end in `.bak`.
pub fn save_library(
  config_path: &Path,
  matches: Vec<Value>,
  base: Option<&SourceFile>,
  merge_files: &[SourceFile],
  today: &str,
) -> Result<SaveResult, String> {
  if let Some(position) = matches.iter().position(|m| !m.is_mapping()) {
    return Err(format!("Snippet {} isn't a YAML mapping. Nothing was saved.", position + 1));
  }
  check_duplicate_triggers(&matches)?;

  let match_dir = config_path.join("match");
  let base_path = match_dir.join(BASE_FILE);

  // A file that changed since loading holds snippets the app hasn't seen, so it can't be replaced.
  let base_bytes = match fs::read(&base_path) {
    Ok(bytes) => Some(bytes),
    Err(e) if e.kind() == ErrorKind::NotFound => None,
    Err(e) => return Err(format!("Couldn't read {BASE_FILE}: {e}")),
  };
  if base_bytes.as_deref().map(fingerprint).as_deref() != base.map(|f| f.fingerprint.as_str()) {
    return Err(changed_on_disk(BASE_FILE));
  }

  let mut sources: Vec<(String, Vec<u8>)> = Vec::new();
  if let Some(bytes) = base_bytes {
    sources.push((BASE_FILE.to_string(), bytes));
  }
  for file in merge_files {
    if !is_mergeable(&file.name) {
      return Err(format!("{} can't be merged into {BASE_FILE}. Nothing was saved.", file.name));
    }
    let bytes = fs::read(match_dir.join(&file.name)).map_err(|_| changed_on_disk(&file.name))?;
    if fingerprint(&bytes) != file.fingerprint {
      return Err(changed_on_disk(&file.name));
    }
    sources.push((file.name.clone(), bytes));
  }

  let mut parsed = Vec::new();
  for (name, bytes) in &sources {
    let file = read_match_file(bytes).map_err(|e| format!("{name} couldn't be read: {e}. Nothing was saved."))?;
    parsed.push((name.clone(), file.rest));
  }
  let mut document = merge_top_level(&parsed)
    .map_err(|problems| format!("{} Nothing was saved.", problems.join(" ")))?;
  let snippets = matches.len();
  document.insert("matches".into(), Value::Sequence(matches));
  let yaml = serde_yaml::to_string(&document).map_err(|e| e.to_string())?;

  let mut backup_dir = None;
  if !merge_files.is_empty() {
    let dir = create_backup_dir(&match_dir, today)?;
    for (name, bytes) in &sources {
      write_backup(&dir, name, bytes)?;
    }
    backup_dir = dir.file_name().map(|name| name.to_string_lossy().to_string());
  }

  write_replacing(&base_path, yaml.as_bytes())?;

  let mut retired = Vec::new();
  for file in merge_files {
    let target = retired_path(&match_dir, &file.name);
    fs::rename(match_dir.join(&file.name), &target)
      .map_err(|e| format!("Saved {BASE_FILE}, but couldn't rename {} to .bak: {e}", file.name))?;
    retired.push(target.file_name().unwrap_or_default().to_string_lossy().to_string());
  }

  Ok(SaveResult {
    base: SourceFile {
      name: BASE_FILE.to_string(),
      fingerprint: fingerprint(yaml.as_bytes()),
      snippets,
    },
    backup_dir,
    retired,
  })
}

fn read_match_file(bytes: &[u8]) -> Result<ParsedMatchFile, String> {
  let text = std::str::from_utf8(bytes).map_err(|_| "it isn't UTF-8 text".to_string())?;
  parse_match_file_content(text)
}

fn fingerprint(bytes: &[u8]) -> String {
  let mut hasher = DefaultHasher::new();
  hasher.write(bytes);
  format!("{:016x}", hasher.finish())
}

fn changed_on_disk(name: &str) -> String {
  format!("{name} changed on disk after the app loaded it. Nothing was saved. Click Reload to load the current files.")
}

fn is_mergeable(name: &str) -> bool {
  name != BASE_FILE
    && !name.starts_with('_')
    && (name.ends_with(".yml") || name.ends_with(".yaml"))
    && Path::new(name).file_name() == Some(OsStr::new(name))
}

/// Combines the top-level keys (other than `matches`) of several match files, or says why it can't.
/// `global_vars` are pooled by name. Any other key must be the same in every file that has it,
/// and a `filter_*` key must be in every file, since it applies to every snippet in its file.
fn merge_top_level(files: &[(String, Mapping)]) -> Result<Mapping, Vec<String>> {
  let mut merged = Mapping::new();
  let mut set_in: HashMap<String, &str> = HashMap::new();
  let mut global_vars: Vec<(&Value, &str)> = Vec::new();
  let mut problems = Vec::new();

  for (file, rest) in files {
    for (key, value) in rest {
      let name = key_name(key);
      if name == "global_vars" {
        if !merged.contains_key(key) {
          merged.insert(key.clone(), Value::Null);
        }
        let vars = match value {
          Value::Null => continue,
          Value::Sequence(vars) => vars,
          _ => {
            problems.push(format!("`global_vars` in {file} isn't a list."));
            continue;
          }
        };
        for var in vars {
          if global_vars.iter().any(|(existing, _)| *existing == var) {
            continue;
          }
          let var_name = var.get("name").and_then(Value::as_str);
          let same_name = global_vars.iter().find(|(existing, _)| {
            var_name.is_some() && existing.get("name").and_then(Value::as_str) == var_name
          });
          match same_name {
            Some((_, other)) => problems.push(format!(
              "Global var `{}` is defined differently in {other} and {file}.",
              var_name.unwrap_or_default()
            )),
            None => global_vars.push((var, file.as_str())),
          }
        }
        continue;
      }

      match merged.get(key) {
        None => {
          merged.insert(key.clone(), value.clone());
          set_in.insert(name, file);
        }
        Some(existing) if existing == value => {}
        Some(_) => problems.push(format!("`{name}` is different in {} and {file}.", set_in[&name])),
      }
    }
  }

  for (key, _) in &merged {
    let name = key_name(key);
    if !name.starts_with("filter_") {
      continue;
    }
    for (file, rest) in files {
      if !rest.contains_key(key) {
        problems.push(format!(
          "`{name}` is set in {} but not in {file}, so their snippets can't share one file.",
          set_in[&name]
        ));
      }
    }
  }

  if merged.contains_key("global_vars") {
    let pooled = global_vars.into_iter().map(|(var, _)| var.clone()).collect();
    merged.insert("global_vars".into(), Value::Sequence(pooled));
  }

  if problems.is_empty() {
    Ok(merged)
  } else {
    Err(problems)
  }
}

fn key_name(key: &Value) -> String {
  key.as_str().map(str::to_string).unwrap_or_else(|| format!("{key:?}"))
}

fn create_backup_dir(match_dir: &Path, today: &str) -> Result<PathBuf, String> {
  let is_date = today.len() == 10
    && today
      .char_indices()
      .all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() });
  if !is_date {
    return Err(format!("{today:?} isn't a YYYY-MM-DD date. Nothing was saved."));
  }

  let mut attempt = 1;
  loop {
    let dir = match_dir.join(backup_dir_name(today, attempt));
    match fs::create_dir(&dir) {
      Ok(()) => return Ok(dir),
      Err(e) if e.kind() == ErrorKind::AlreadyExists => attempt += 1,
      Err(e) => return Err(format!("Couldn't create {}: {e}. Nothing was saved.", dir.display())),
    }
  }
}

fn backup_dir_name(today: &str, attempt: usize) -> String {
  if attempt == 1 {
    format!("backup-{today}")
  } else {
    format!("backup-{today}-{attempt}")
  }
}

/// The folder `create_backup_dir` would create now.
fn next_backup_dir(match_dir: &Path, today: &str) -> PathBuf {
  let mut attempt = 1;
  loop {
    let dir = match_dir.join(backup_dir_name(today, attempt));
    if !dir.exists() {
      return dir;
    }
    attempt += 1;
  }
}

// Backup copies end in .bak: Espanso loads every .yml/.yaml under match/, subfolders included.
fn write_backup(dir: &Path, name: &str, bytes: &[u8]) -> Result<(), String> {
  let path = dir.join(format!("{name}.bak"));
  fs::write(&path, bytes).map_err(|e| format!("Couldn't back up {name}: {e}. Nothing was saved."))?;
  match fs::read(&path) {
    Ok(copy) if copy == bytes => Ok(()),
    _ => Err(format!("The backup of {name} doesn't match the original. Nothing was saved.")),
  }
}

// Write, then rename over the old file, so Espanso's auto-reload never reads a half-written file.
fn write_replacing(path: &Path, bytes: &[u8]) -> Result<(), String> {
  let temp = path.with_extension("yml.saving");
  fs::write(&temp, bytes)
    .and_then(|()| fs::rename(&temp, path))
    .map_err(|e| format!("Couldn't write {}: {e}", path.display()))
}

fn retired_path(match_dir: &Path, name: &str) -> PathBuf {
  let mut path = match_dir.join(format!("{name}.bak"));
  let mut attempt = 2;
  while path.exists() {
    path = match_dir.join(format!("{name}.{attempt}.bak"));
    attempt += 1;
  }
  path
}

/// Creates `config/espanso-manager.yml`, or updates it if it still has the exact text an older
/// version wrote. A file the user changed is left alone. Returns whether it was created.
pub fn ensure_manager_config(config_path: &Path) -> Result<bool, String> {
  let config_dir = config_path.join("config");
  let path = config_dir.join(MANAGER_CONFIG_FILE);
  match fs::read(&path) {
    Ok(existing) => {
      if existing == OLD_MANAGER_CONFIG.as_bytes() {
        write_replacing(&path, MANAGER_CONFIG.as_bytes())?;
      }
      return Ok(false);
    }
    Err(e) if e.kind() == ErrorKind::NotFound => {}
    Err(e) => return Err(format!("Couldn't read {}: {e}", path.display())),
  }
  fs::create_dir_all(&config_dir)
    .and_then(|()| fs::write(&path, MANAGER_CONFIG))
    .map_err(|e| format!("Couldn't create {}: {e}", path.display()))?;
  Ok(true)
}

/// Runs `espanso <args>` with the first espanso program that starts.
fn run_espanso(args: &[&str]) -> Option<std::process::Output> {
  espanso_programs().iter().find_map(|program| espanso_command(program).args(args).output().ok())
}

pub fn restart_espanso_daemon() -> Result<String, String> {
  let Some(output) = run_espanso(&["restart"]) else {
    return Err("Couldn't find the espanso program. Is Espanso installed?".to_string());
  };
  if output.status.success() {
    return Ok(String::from_utf8_lossy(&output.stdout).to_string());
  }
  let message = [&output.stderr, &output.stdout]
    .iter()
    .map(|bytes| String::from_utf8_lossy(bytes).trim().to_string())
    .find(|text| !text.is_empty())
    .unwrap_or_else(|| format!("espanso restart failed ({}).", output.status));
  Err(message)
}

/// What `espanso <args>` prints, whether or not it succeeds, or why it couldn't run.
fn espanso_says(args: &[&str]) -> String {
  let Some(output) = run_espanso(args) else {
    return "(couldn't run espanso: is it installed?)".to_string();
  };
  let text = [&output.stdout, &output.stderr]
    .iter()
    .map(|bytes| String::from_utf8_lossy(bytes).trim().to_string())
    .filter(|text| !text.is_empty())
    .collect::<Vec<_>>()
    .join("\n");
  if text.is_empty() {
    format!("(no answer, {})", output.status)
  } else {
    text
  }
}

const REPORT_FILE_LIMIT: usize = 300_000;
const REPORT_LOG_LINES: usize = 300;

/// One text file someone helping can read to see why a snippet doesn't expand or types the wrong text:
/// which Espanso is installed and whether it's running, problems Espanso would hit (files it can't read,
/// triggers set more than once), every file it reads from `match/` (packages included) and `config/`,
/// and the end of its log. Files Espanso skips, like `.bak` backups, are listed by name only.
pub fn support_report(config_path: &Path, app_version: &str, saved_at: &str) -> String {
  let mut report = vec![
    format!("Espanso Manager {app_version}, saved {saved_at}"),
    format!("Computer: {}", computer_description()),
    format!("Espanso: {}", espanso_says(&["--version"])),
    format!("Running: {}", espanso_says(&["status"])),
    format!("Config folder: {}", config_path.display()),
    String::new(),
  ];

  let mut readable = Vec::new();
  let mut skipped = Vec::new();
  for dir in ["match", "config"] {
    for path in files_under(&config_path.join(dir)) {
      let name = report_name(config_path, &path);
      if is_yaml(&path) {
        readable.push((name, path));
      } else if path.file_name() != Some(OsStr::new(".DS_Store")) {
        let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        skipped.push(format!("{name} ({size} bytes)"));
      }
    }
  }

  report.push("===== Problems Espanso would hit =====".to_string());
  let problems = report_problems(&readable);
  report.extend(if problems.is_empty() { vec!["(none found)".to_string()] } else { problems });
  report.push(String::new());

  for (name, path) in &readable {
    report.push(format!("===== {name} ====="));
    report.push(match fs::read(path) {
      Ok(bytes) if bytes.len() > REPORT_FILE_LIMIT => format!(
        "{}\n… (cut here: the file is {} KB)",
        String::from_utf8_lossy(&bytes[..REPORT_FILE_LIMIT]),
        bytes.len() / 1000
      ),
      Ok(bytes) => String::from_utf8_lossy(&bytes).trim_end().to_string(),
      Err(e) => format!("(couldn't read it: {e})"),
    });
    report.push(String::new());
  }

  report.push("===== Files Espanso doesn't read =====".to_string());
  report.extend(if skipped.is_empty() { vec!["(none)".to_string()] } else { skipped });
  report.push(String::new());

  report.push(format!("===== Espanso log (last {REPORT_LOG_LINES} lines) ====="));
  let log = espanso_says(&["log"]);
  let lines: Vec<&str> = log.lines().collect();
  report.push(lines[lines.len().saturating_sub(REPORT_LOG_LINES)..].join("\n"));
  report.push(String::new());
  report.join("\n")
}

/// What a bug report fills in for the reporter. Bug reports are public, so no snippet text is included.
#[derive(Debug, Serialize)]
pub struct BugReportDetails {
  pub computer: String,
  pub espanso: String,
  pub running: String,
  /// The same problems the report from `support_report` lists. Empty when `config_path` is `None`.
  pub problems: Vec<String>,
}

pub fn bug_report_details(config_path: Option<&Path>) -> BugReportDetails {
  let problems = config_path
    .map(|config| {
      let files: Vec<(String, PathBuf)> = files_under(&config.join("match"))
        .into_iter()
        .filter(|path| is_yaml(path))
        .map(|path| (report_name(config, &path), path))
        .collect();
      report_problems(&files)
    })
    .unwrap_or_default();
  BugReportDetails {
    computer: computer_description(),
    espanso: espanso_says(&["--version"]),
    running: espanso_says(&["status"]),
    problems,
  }
}

/// Match files Espanso can't read, and triggers set more than once. Files starting with `_` are left
/// out of the trigger check, since Espanso reads them only through another file's `imports:`.
fn report_problems(files: &[(String, PathBuf)]) -> Vec<String> {
  let mut problems = Vec::new();
  let mut uses: BTreeMap<String, Vec<String>> = BTreeMap::new();
  for (name, path) in files {
    if !name.starts_with("match/") {
      continue;
    }
    let parsed = fs::read(path).map_err(|e| e.to_string()).and_then(|bytes| read_match_file(&bytes));
    let file = match parsed {
      Ok(file) => file,
      Err(e) => {
        problems.push(format!("Espanso can't read {name}: {e}."));
        continue;
      }
    };
    if path.file_name().is_some_and(|f| f.to_string_lossy().starts_with('_')) {
      continue;
    }
    for trigger in file.matches.iter().flat_map(match_triggers) {
      let trigger = trigger.trim();
      if !trigger.is_empty() {
        uses.entry(trigger.to_string()).or_default().push(name.clone());
      }
    }
  }
  for (trigger, files) in uses.into_iter().filter(|(_, files)| files.len() > 1) {
    let mut unique: Vec<&str> = Vec::new();
    for file in &files {
      if !unique.contains(&file.as_str()) {
        unique.push(file);
      }
    }
    problems.push(format!(
      "Trigger \"{trigger}\" is set {} times ({}), so Espanso asks which one to use or types another.",
      files.len(),
      unique.join(", ")
    ));
  }
  problems
}

fn computer_description() -> String {
  let mut text = format!("{} {}", std::env::consts::OS, std::env::consts::ARCH);
  if std::env::consts::OS == "macos" {
    if let Ok(output) = Command::new("sw_vers").arg("-productVersion").output() {
      let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
      if !version.is_empty() {
        text = format!("macOS {version} ({})", std::env::consts::ARCH);
      }
    }
  }
  text
}

/// Every file inside `dir` and its subfolders, sorted by path.
fn files_under(dir: &Path) -> Vec<PathBuf> {
  let mut files = Vec::new();
  let mut pending = vec![dir.to_path_buf()];
  while let Some(current) = pending.pop() {
    let Ok(entries) = fs::read_dir(&current) else {
      continue;
    };
    for entry in entries.flatten() {
      let path = entry.path();
      if path.is_dir() {
        pending.push(path);
      } else {
        files.push(path);
      }
    }
  }
  files.sort();
  files
}

fn is_yaml(path: &Path) -> bool {
  matches!(path.extension().and_then(OsStr::to_str), Some("yml" | "yaml"))
}

/// A path inside the config folder, with `/` between folders on every system.
fn report_name(config_path: &Path, path: &Path) -> String {
  path
    .strip_prefix(config_path)
    .unwrap_or(path)
    .components()
    .map(|part| part.as_os_str().to_string_lossy().to_string())
    .collect::<Vec<_>>()
    .join("/")
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::sync::atomic::{AtomicUsize, Ordering};

  const TODAY: &str = "2026-11-14";

  fn empty_dir() -> PathBuf {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
      "espanso-manager-test-{}-{}",
      std::process::id(),
      NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
  }

  fn config_with(files: &[(&str, &str)]) -> PathBuf {
    let dir = empty_dir();
    fs::create_dir_all(dir.join("match").join("packages")).unwrap();
    for (name, content) in files {
      fs::write(dir.join("match").join(name), content).unwrap();
    }
    dir
  }

  fn save_loaded(config: &Path, library: &SnippetLibrary) -> Result<SaveResult, String> {
    save_library(config, library.matches.clone(), library.base.as_ref(), &library.merge_files, TODAY)
  }

  fn read(config: &Path, name: &str) -> String {
    fs::read_to_string(config.join("match").join(name)).unwrap()
  }

  fn yaml(text: &str) -> Value {
    serde_yaml::from_str(text).unwrap()
  }

  #[test]
  fn parse_keeps_matches_without_a_plain_trigger() {
    let parsed = parse_match_file_content(
      r#"
matches:
  - triggers: [":hi", ":hello"]
    replace: Hello
  - regex: ":d(?P<n>\\d+)"
    replace: "{{n}}"
  - trigger: ":md"
    markdown: "**bold**"
    search_terms: [bold]
"#,
    )
    .unwrap();
    assert_eq!(parsed.matches.len(), 3);
    assert_eq!(match_triggers(&parsed.matches[0]), [":hi", ":hello"]);
    assert!(match_triggers(&parsed.matches[1]).is_empty());
    assert_eq!(parsed.matches[2]["search_terms"], yaml("[bold]"));
    assert!(parse_match_file_content("").unwrap().matches.is_empty());
  }

  #[test]
  fn duplicates_are_trimmed_and_case_sensitive() {
    assert!(check_duplicate_triggers(&[yaml("trigger: ':post'"), yaml("trigger: ':Post'")]).is_ok());

    let across =
      check_duplicate_triggers(&[yaml("trigger: ':post'"), yaml("triggers: [':x', ' :post ']")]).unwrap_err();
    assert!(across.contains("\":post\""), "{across}");

    let within = check_duplicate_triggers(&[yaml("triggers: [':x', ':x']")]).unwrap_err();
    assert!(within.contains("same snippet"), "{within}");
  }

  #[test]
  fn first_save_moves_everything_into_base_and_keeps_backups() {
    let base = "matches:\n- trigger: ':a'\n  replace: A\n";
    let other = "global_vars:\n- name: me\n  type: echo\n  params:\n    echo: Sam\nmatches:\n- triggers: [':b', ':bb']\n  replace: B {{me}}\n- regex: x(\\d)\n  replace: X\n";
    let shared = "matches:\n- trigger: ':s'\n  replace: S\n";
    let config = config_with(&[("base.yml", base), ("default.yml", other), ("_shared.yml", shared)]);

    let library = load_library(&config, TODAY).unwrap();
    assert!(library.problems.is_empty(), "{:?}", library.problems);
    assert_eq!(library.matches.len(), 3);
    assert_eq!(library.merge_files.len(), 1);
    assert_eq!(library.base.as_ref().unwrap().snippets, 1);
    assert_eq!(library.merge_files[0].snippets, 2);
    let backup = config.join("match").join("backup-2026-11-14");
    assert_eq!(library.merge_backup, Some(backup.to_string_lossy().to_string()));

    let result = save_loaded(&config, &library).unwrap();
    assert_eq!(result.backup_dir.as_deref(), Some("backup-2026-11-14"));
    assert_eq!(result.retired, ["default.yml.bak"]);
    assert_eq!(result.base.snippets, 3);
    assert_eq!(read(&config, "backup-2026-11-14/base.yml.bak"), base);
    assert_eq!(read(&config, "backup-2026-11-14/default.yml.bak"), other);
    assert_eq!(read(&config, "default.yml.bak"), other);
    assert_eq!(read(&config, "_shared.yml"), shared);
    assert!(!config.join("match/default.yml").exists());

    let reloaded = load_library(&config, TODAY).unwrap();
    assert!(reloaded.merge_files.is_empty() && reloaded.merge_backup.is_none());
    assert_eq!(reloaded.matches, library.matches);
    let saved = parse_match_file_content(&read(&config, BASE_FILE)).unwrap();
    assert_eq!(
      saved.rest.get("global_vars"),
      Some(&yaml("[{name: me, type: echo, params: {echo: Sam}}]"))
    );

    let again = save_loaded(&config, &reloaded).unwrap();
    assert!(again.backup_dir.is_none() && again.retired.is_empty());
    assert!(!config.join("match/backup-2026-11-14-2").exists());
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn save_refuses_duplicates_and_changes_nothing() {
    let base = "matches:\n- trigger: ':a'\n  replace: one\n";
    let other = "matches:\n- trigger: ':a '\n  replace: two\n";
    let config = config_with(&[("base.yml", base), ("other.yml", other)]);
    let library = load_library(&config, TODAY).unwrap();
    assert_eq!(library.matches.len(), 2);

    let error = save_loaded(&config, &library).unwrap_err();
    assert!(error.contains("\":a\""), "{error}");
    assert_eq!(read(&config, "base.yml"), base);
    assert_eq!(read(&config, "other.yml"), other);
    assert!(!config.join("match/backup-2026-11-14").exists());
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn files_that_cannot_be_combined_block_saving() {
    let base = "global_vars:\n- name: me\n  type: echo\n  params: {echo: Sam}\nmatches: []\n";
    let other = "filter_title: Chrome\nglobal_vars:\n- name: me\n  type: echo\n  params: {echo: Kim}\nmatches:\n- trigger: ':b'\n  replace: B\n";
    let config = config_with(&[("base.yml", base), ("other.yml", other)]);

    let library = load_library(&config, TODAY).unwrap();
    let problems = library.problems.join("\n");
    assert!(problems.contains("`me`") && problems.contains("filter_title"), "{problems}");
    assert!(save_loaded(&config, &library).is_err());
    assert_eq!(read(&config, "other.yml"), other);
    assert!(!config.join("match/backup-2026-11-14").exists());
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn backup_folder_shown_before_saving_is_the_one_saving_creates() {
    let config = config_with(&[
      ("base.yml", "matches: []\n"),
      ("other.yml", "matches:\n- trigger: ':b'\n  replace: B\n"),
    ]);
    fs::create_dir(config.join("match").join("backup-2026-11-14")).unwrap();

    let library = load_library(&config, TODAY).unwrap();
    let expected = config.join("match").join("backup-2026-11-14-2");
    assert_eq!(library.merge_backup, Some(expected.to_string_lossy().to_string()));
    let result = save_loaded(&config, &library).unwrap();
    assert_eq!(result.backup_dir.as_deref(), Some("backup-2026-11-14-2"));
    assert_eq!(read(&config, "backup-2026-11-14-2/other.yml.bak"), "matches:\n- trigger: ':b'\n  replace: B\n");
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn manager_config_matches_only_this_app_and_keeps_user_changes() {
    let config = config_with(&[]);
    assert!(ensure_manager_config(&config).unwrap());

    let path = config.join("config").join(MANAGER_CONFIG_FILE);
    let filter_of = |text: &str| regex::Regex::new(yaml(text)["filter_exec"].as_str().unwrap()).unwrap();
    let settings = yaml(&fs::read_to_string(&path).unwrap());
    assert_eq!(settings["enable"], Value::Bool(false));
    let filter = filter_of(MANAGER_CONFIG);
    for exec in [
      "/Applications/Espanso Manager.app",
      "/Users/me/Applications/Espanso Manager.app",
      "/Applications/espanso-manager.app",
      "/Users/me/Projects/espanso-manager/src-tauri/target/debug/espanso-manager",
      r"C:\Program Files\Espanso Manager\espanso-manager.exe",
    ] {
      assert!(filter.is_match(exec), "{exec}");
    }
    for exec in [
      "/Applications/Espanso.app",
      "/Applications/Safari.app",
      "/usr/local/bin/espanso",
      r"C:\Users\Me\AppData\Local\Programs\Espanso\espansod.exe",
    ] {
      assert!(!filter.is_match(exec), "{exec}");
    }

    // The file older versions wrote doesn't match the renamed app, so it's updated.
    assert!(!filter_of(OLD_MANAGER_CONFIG).is_match("/Applications/Espanso Manager.app"));
    fs::write(&path, OLD_MANAGER_CONFIG).unwrap();
    assert!(!ensure_manager_config(&config).unwrap());
    assert_eq!(fs::read_to_string(&path).unwrap(), MANAGER_CONFIG);

    fs::write(&path, "enable: true\n").unwrap();
    assert!(!ensure_manager_config(&config).unwrap());
    assert_eq!(fs::read_to_string(&path).unwrap(), "enable: true\n");
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn config_path_fallback_follows_espanso_order() {
    let home = empty_dir();
    let app_data = empty_dir();
    let dot_config = home.join(".config").join("espanso");
    let library = home.join("Library").join("Application Support").join("espanso");

    assert_eq!(fallback_config_dir("macos", Some(&home), None), None);
    fs::create_dir_all(library.parent().unwrap()).unwrap();
    fs::write(&library, "not a folder").unwrap();
    assert_eq!(fallback_config_dir("macos", Some(&home), None), None);
    fs::remove_file(&library).unwrap();

    fs::create_dir_all(&library).unwrap();
    assert_eq!(fallback_config_dir("macos", Some(&home), None), Some(library.clone()));
    assert_eq!(fallback_config_dir("linux", Some(&home), None), None);

    // Like Espanso itself, prefer ~/.config/espanso when both exist.
    fs::create_dir_all(&dot_config).unwrap();
    assert_eq!(fallback_config_dir("macos", Some(&home), None), Some(dot_config.clone()));
    assert_eq!(fallback_config_dir("linux", Some(&home), None), Some(dot_config.clone()));
    assert_eq!(fallback_config_dir("macos", None, None), None);

    // Windows only uses %APPDATA%\espanso.
    assert_eq!(fallback_config_dir("windows", Some(&home), Some(&app_data)), None);
    fs::create_dir_all(app_data.join("espanso")).unwrap();
    assert_eq!(fallback_config_dir("windows", Some(&home), Some(&app_data)), Some(app_data.join("espanso")));
    assert_eq!(fallback_config_dir("windows", Some(&home), None), None);

    fs::remove_dir_all(&home).unwrap();
    fs::remove_dir_all(&app_data).unwrap();
  }

  #[test]
  fn reads_the_config_folder_from_espanso_path() {
    let mac = "Config: /Users/me/.config/espanso\nPackages: /Users/me/.config/espanso/match/packages\nRuntime: /Users/me/Library/Caches/espanso\n";
    assert_eq!(config_dir_from_path_output(mac), Some(PathBuf::from("/Users/me/.config/espanso")));
    let windows = "Config: C:\\Users\\Me\\AppData\\Roaming\\espanso\r\nPackages: C:\\Users\\Me\\AppData\\Roaming\\espanso\\match\\packages\r\n";
    assert_eq!(config_dir_from_path_output(windows), Some(PathBuf::from(r"C:\Users\Me\AppData\Roaming\espanso")));
    assert_eq!(config_dir_from_path_output("Config:   \nPackages: /x\n"), None);
    assert_eq!(config_dir_from_path_output(""), None);
  }

  #[test]
  fn windows_looks_for_espanso_on_path_then_in_local_app_data() {
    let local = Path::new(r"C:\Users\Me\AppData\Local");
    let installed = local.join("Programs").join("Espanso");
    assert_eq!(
      espanso_programs_for("windows", None, Some(local)),
      [
        PathBuf::from("espanso"),
        PathBuf::from("espanso.cmd"),
        installed.join("espanso.exe"),
        installed.join("espansod.exe"),
      ]
    );
    let mac = espanso_programs_for("macos", Some(Path::new("/Users/me")), None);
    assert_eq!(mac[0], PathBuf::from("/Applications/Espanso.app/Contents/MacOS/espanso"));
    assert!(mac.contains(&PathBuf::from("espanso")));
  }

  #[test]
  fn save_refuses_files_changed_since_loading() {
    let config = config_with(&[
      ("base.yml", "matches: []\n"),
      ("other.yml", "matches:\n- trigger: ':b'\n  replace: B\n"),
    ]);
    let library = load_library(&config, TODAY).unwrap();
    let edited = "matches:\n- trigger: ':b'\n  replace: B\n- trigger: ':c'\n  replace: C\n";
    fs::write(config.join("match/other.yml"), edited).unwrap();

    let error = save_loaded(&config, &library).unwrap_err();
    assert!(error.contains("other.yml"), "{error}");
    assert_eq!(read(&config, "other.yml"), edited);
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn support_report_has_the_files_espanso_reads_and_its_problems() {
    let config = config_with(&[
      ("base.yml", "matches:\n- trigger: ':hi'\n  replace: Hello\n- trigger: ':bye'\n  replace: Bye\n"),
      ("_shared.yml", "matches:\n- trigger: ':bye'\n  replace: Later\n"),
      ("broken.yml", "matches: [\n"),
      ("old.yml.bak", "matches:\n- trigger: ':old'\n  replace: Old\n"),
    ]);
    let package = config.join("match/packages/greetings");
    fs::create_dir_all(&package).unwrap();
    fs::write(package.join("package.yml"), "matches:\n- trigger: ':hi'\n  replace: Hey there\n").unwrap();
    fs::write(package.join("_manifest.yml"), "name: greetings\nversion: 0.1.0\n").unwrap();
    fs::create_dir_all(config.join("match/backup-2026-11-14")).unwrap();
    fs::write(config.join("match/backup-2026-11-14/base.yml.bak"), "matches: []\n").unwrap();
    fs::create_dir_all(config.join("config")).unwrap();
    fs::write(config.join("config/default.yml"), "backend: Clipboard\n").unwrap();
    fs::write(config.join("config").join(MANAGER_CONFIG_FILE), MANAGER_CONFIG).unwrap();

    let report = support_report(&config, "9.9.9", "11/28/2026, 5:00:00 PM");

    assert!(report.starts_with("Espanso Manager 9.9.9, saved 11/28/2026, 5:00:00 PM\nComputer: "), "{report}");
    assert!(report.contains(&format!("\nConfig folder: {}\n", config.display())), "{report}");
    assert!(report.contains("===== match/base.yml =====\nmatches:\n- trigger: ':hi'\n  replace: Hello\n"), "{report}");
    assert!(report.contains("===== match/packages/greetings/package.yml =====\nmatches:\n- trigger: ':hi'\n  replace: Hey there\n"), "{report}");
    assert!(report.contains("===== config/default.yml =====\nbackend: Clipboard\n"), "{report}");
    assert!(report.contains(&format!("===== config/{MANAGER_CONFIG_FILE} =====\n")), "{report}");
    assert!(report.contains(
      "Trigger \":hi\" is set 2 times (match/base.yml, match/packages/greetings/package.yml), so Espanso asks which one to use or types another."
    ), "{report}");
    assert!(!report.contains("Trigger \":bye\""), "a _ file is read only through imports: {report}");
    assert!(report.contains("Espanso can't read match/broken.yml:"), "{report}");
    assert!(report.contains("match/old.yml.bak ("), "{report}");
    assert!(report.contains("match/backup-2026-11-14/base.yml.bak ("), "{report}");
    assert!(!report.contains("===== match/old.yml.bak"), "skipped files are listed, not copied: {report}");
    assert!(!report.contains(":old"), "{report}");
    assert!(report.contains("\n===== Espanso log (last 300 lines) =====\n"), "{report}");
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn bug_report_details_list_problems_but_no_snippet_text() {
    let config = config_with(&[
      ("base.yml", "matches:\n- trigger: ':addr'\n  replace: 1 Private Lane\n"),
      ("other.yml", "matches:\n- trigger: ':addr'\n  replace: 2 Secret Street\n"),
    ]);
    let details = bug_report_details(Some(&config));
    assert_eq!(
      details.problems,
      vec!["Trigger \":addr\" is set 2 times (match/base.yml, match/other.yml), so Espanso asks which one to use or types another."]
    );
    let shown = format!("{} {} {} {:?}", details.computer, details.espanso, details.running, details.problems);
    assert!(!shown.contains("Private Lane") && !shown.contains("Secret Street"), "{shown}");
    assert!(!details.computer.is_empty());
    assert!(bug_report_details(None).problems.is_empty());
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn support_report_cuts_a_huge_file_and_lists_no_problems_when_there_are_none() {
    let config = config_with(&[("base.yml", "matches:\n- trigger: ':a'\n  replace: A\n")]);
    let package = config.join("match/packages/big");
    fs::create_dir_all(&package).unwrap();
    let big = format!("matches:\n- trigger: ':big'\n  replace: '{}'\n", "x".repeat(REPORT_FILE_LIMIT + 1000));
    fs::write(package.join("package.yml"), &big).unwrap();

    let report = support_report(&config, "9.9.9", "now");

    assert!(report.contains("===== Problems Espanso would hit =====\n(none found)\n"), "{report}");
    assert!(report.contains(&format!("… (cut here: the file is {} KB)", big.len() / 1000)), "{}", &report[..400]);
    assert!(report.len() < REPORT_FILE_LIMIT + 50_000);
    fs::remove_dir_all(&config).unwrap();
  }
}
