/** One entry of a match file's `matches:` list. Keys the app doesn't edit are saved back unchanged. */
export interface EspansoMatch {
  trigger?: string;
  triggers?: string[];
  regex?: string;
  replace?: string;
  label?: string;
  vars?: any[];
  word?: boolean;
  left_word?: boolean;
  right_word?: boolean;
  propagate_case?: boolean;
  uppercase_style?: string;
  force_clipboard?: boolean;
  force_mode?: string;
  image_path?: string;
  form?: string;
  form_fields?: any;
  [key: string]: unknown;
}

/** What a bug report fills in. Reports are public, so there's no snippet text. */
export interface BugReportDetails {
  computer: string;
  espanso: string;
  running: string;
  problems: string[];
}

export interface SourceFile {
  name: string;
  fingerprint: string;
  /** How many snippets were read from it. */
  snippets: number;
}

export interface SnippetLibrary {
  matches: EspansoMatch[];
  base: SourceFile | null;
  merge_files: SourceFile[];
  problems: string[];
  /** The folder saving would back the files up to, when there are `merge_files`. */
  merge_backup: string | null;
}

export interface SaveResult {
  base: SourceFile;
  backup_dir: string | null;
  retired: string[];
}
