export interface EspansoMatch {
  trigger: string;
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
}

export interface MatchFile {
  path: string;
  name: string;
  matches: EspansoMatch[];
  global_vars?: any[];
  filter_title?: string;
  filter_exec?: string;
  filter_os?: string;
}
