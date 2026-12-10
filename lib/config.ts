// Loads the playbook (config/playbook.json, v2) and the objectives. Both are data files: edit them, no code change needed.
import objectivesJson from "@/config/objectives.json";
import playbookJson from "@/config/playbook.json";

export type Objective = {
  id: string;
  label: string;
  hook_focus: string;
  hook_rule: string;
  cta: string;
  metric: string;
  ui: { title: string; hook: string; cta: string; live_cta: string; live_metric: string }; // short text for the Goal cards
};

export type HookType = { pattern: string; objectives: string[]; channels_only?: string[] };

export type Channel = {
  id: string;
  name: string;
  format: string;
  reason_template: string;
  allowed_hooks: string[];
  structure: string[];
  cta: Record<string, string>;
  checks: Record<string, number | boolean | string | string[]>;
  labels: string[];
  utm: { source: string; medium: string };
  sequence_day: number;
  results_note?: string;
  requires_opt_in: boolean;
};

type Playbook = {
  selection: {
    base_scores: Record<string, Record<string, number>>;
    audience_bonuses: { keywords: string[]; channel: string; add: number }[];
    penalties: { condition: string; channel: string; add: number }[];
    pick: { top_n: number; include_4th_if_within: number };
    tie_break_order: string[];
  };
  hook_types: Record<string, HookType>;
  global_checks: {
    banned_phrases: string[];
    no_all_caps_words_min_length: number;
    hook_max_word_overlap: number;
  };
  channels: Record<string, Omit<Channel, "id" | "requires_opt_in">>;
  tracking: { untrackable_note: string };
  advisor: { min_real_clicks_total: number };
};

const playbook = playbookJson as unknown as Playbook;

export const OBJECTIVES = objectivesJson as Record<string, Objective>;
export const SELECTION = playbook.selection;
export const HOOK_TYPES = playbook.hook_types;
export const GLOBAL = playbook.global_checks;
export const TRACKING = playbook.tracking;
export const ADVISOR = playbook.advisor;

export const CHANNELS: Channel[] = Object.entries(playbook.channels).map(([id, c]) => ({
  id,
  ...c,
  requires_opt_in: c.labels.join(" ").toLowerCase().includes("opted-in"),
}));

export const getChannel = (id: string) => CHANNELS.find((c) => c.id === id);
