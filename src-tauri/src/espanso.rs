use dirs::home_dir;
use serde::{Deserialize, Serialize};
use serde_yaml::{Mapping, Value};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::ffi::OsStr;
use std::fs;
use std::hash::Hasher;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::Command;

/// The one match file the app keeps every snippet in.
pub const BASE_FILE: &str = "base.yml";

/// Espanso can only be switched off per app, not per text field, so this app-specific config
/// switches it off while Espanso Manager is focused. On macOS Espanso matches `filter_exec`
/// against the bundle path: `…/espanso-manager.app`, or the binary itself in a dev build.
const MANAGER_CONFIG_FILE: &str = "espanso-manager.yml";
const MANAGER_CONFIG: &str = r#"# Added by Espanso Manager so that triggers typed into its editor don't expand.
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

pub fn load_library(config_path: &Path) -> Result<SnippetLibrary, String> {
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
  };
  let mut parsed = Vec::new();

  for name in names {
    let bytes = fs::read(match_dir.join(&name)).map_err(|e| format!("Couldn't read {name}: {e}"))?;
    match read_match_file(&bytes) {
      Ok(file) => {
        library.matches.extend(file.matches);
        parsed.push((name.clone(), file.rest));
      }
      Err(e) => library.problems.push(format!("{name} couldn't be read: {e}.")),
    }

    let source = SourceFile { fingerprint: fingerprint(&bytes), name };
    if source.name == BASE_FILE {
      library.base = Some(source);
    } else {
      library.merge_files.push(source);
    }
  }

  if let Err(problems) = merge_top_level(&parsed) {
    library.problems.extend(problems);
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
    let name = if attempt == 1 {
      format!("backup-{today}")
    } else {
      format!("backup-{today}-{attempt}")
    };
    let dir = match_dir.join(name);
    match fs::create_dir(&dir) {
      Ok(()) => return Ok(dir),
      Err(e) if e.kind() == ErrorKind::AlreadyExists => attempt += 1,
      Err(e) => return Err(format!("Couldn't create {}: {e}. Nothing was saved.", dir.display())),
    }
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

/// Creates `config/espanso-manager.yml` unless it exists. Returns whether it was created.
pub fn ensure_manager_config(config_path: &Path) -> Result<bool, String> {
  let config_dir = config_path.join("config");
  let path = config_dir.join(MANAGER_CONFIG_FILE);
  if path.exists() {
    return Ok(false);
  }
  fs::create_dir_all(&config_dir)
    .and_then(|()| fs::write(&path, MANAGER_CONFIG))
    .map_err(|e| format!("Couldn't create {}: {e}", path.display()))?;
  Ok(true)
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

#[cfg(test)]
mod tests {
  use super::*;
  use std::sync::atomic::{AtomicUsize, Ordering};

  const TODAY: &str = "2026-11-14";

  fn config_with(files: &[(&str, &str)]) -> PathBuf {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
      "espanso-manager-test-{}-{}",
      std::process::id(),
      NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let _ = fs::remove_dir_all(&dir);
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

    let library = load_library(&config).unwrap();
    assert!(library.problems.is_empty(), "{:?}", library.problems);
    assert_eq!(library.matches.len(), 3);
    assert_eq!(library.merge_files.len(), 1);

    let result = save_loaded(&config, &library).unwrap();
    assert_eq!(result.backup_dir.as_deref(), Some("backup-2026-11-14"));
    assert_eq!(result.retired, ["default.yml.bak"]);
    assert_eq!(read(&config, "backup-2026-11-14/base.yml.bak"), base);
    assert_eq!(read(&config, "backup-2026-11-14/default.yml.bak"), other);
    assert_eq!(read(&config, "default.yml.bak"), other);
    assert_eq!(read(&config, "_shared.yml"), shared);
    assert!(!config.join("match/default.yml").exists());

    let reloaded = load_library(&config).unwrap();
    assert!(reloaded.merge_files.is_empty());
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
    let library = load_library(&config).unwrap();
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

    let library = load_library(&config).unwrap();
    let problems = library.problems.join("\n");
    assert!(problems.contains("`me`") && problems.contains("filter_title"), "{problems}");
    assert!(save_loaded(&config, &library).is_err());
    assert_eq!(read(&config, "other.yml"), other);
    assert!(!config.join("match/backup-2026-11-14").exists());
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn manager_config_matches_only_this_app_and_is_never_overwritten() {
    let config = config_with(&[]);
    assert!(ensure_manager_config(&config).unwrap());

    let path = config.join("config").join(MANAGER_CONFIG_FILE);
    let settings = yaml(&fs::read_to_string(&path).unwrap());
    assert_eq!(settings["enable"], Value::Bool(false));
    let filter = regex::Regex::new(settings["filter_exec"].as_str().unwrap()).unwrap();
    for exec in [
      "/Applications/espanso-manager.app",
      "/Users/me/Projects/espanso-manager/src-tauri/target/debug/espanso-manager",
      r"C:\Program Files\espanso-manager\espanso-manager.exe",
    ] {
      assert!(filter.is_match(exec), "{exec}");
    }
    for exec in ["/Applications/Espanso.app", "/Applications/Safari.app", "/usr/local/bin/espanso"] {
      assert!(!filter.is_match(exec), "{exec}");
    }

    fs::write(&path, "enable: true\n").unwrap();
    assert!(!ensure_manager_config(&config).unwrap());
    assert_eq!(fs::read_to_string(&path).unwrap(), "enable: true\n");
    fs::remove_dir_all(&config).unwrap();
  }

  #[test]
  fn save_refuses_files_changed_since_loading() {
    let config = config_with(&[
      ("base.yml", "matches: []\n"),
      ("other.yml", "matches:\n- trigger: ':b'\n  replace: B\n"),
    ]);
    let library = load_library(&config).unwrap();
    let edited = "matches:\n- trigger: ':b'\n  replace: B\n- trigger: ':c'\n  replace: C\n";
    fs::write(config.join("match/other.yml"), edited).unwrap();

    let error = save_loaded(&config, &library).unwrap_err();
    assert!(error.contains("other.yml"), "{error}");
    assert_eq!(read(&config, "other.yml"), edited);
    fs::remove_dir_all(&config).unwrap();
  }
}
