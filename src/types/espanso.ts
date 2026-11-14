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

export interface SourceFile {
  name: string;
  fingerprint: string;
}

export interface SnippetLibrary {
  matches: EspansoMatch[];
  base: SourceFile | null;
  merge_files: SourceFile[];
  problems: string[];
}

export interface SaveResult {
  base: SourceFile;
  backup_dir: string | null;
  retired: string[];
}
