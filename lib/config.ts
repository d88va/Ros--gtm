// Loads the playbooks. These are data files, so fresh input needs no code change.
import objectivesJson from "@/config/objectives.json";
import channelsJson from "@/config/channels.json";

export type Objective = {
  id: string;
  label: string;
  hook_focus: string;
  hook_rule: string;
  cta: string;
  metric: string;
};

export type Channel = {
  id: string;
  name: string;
  audience_tags: string[];
  best_for_objectives: string[];
  max_chars: number;
  structure: string;
  cta_style: Record<string, string>;
  platform_note: string;
  requires_opt_in: boolean;
};

export const OBJECTIVES = objectivesJson as Record<string, Objective>;
export const CHANNELS = channelsJson as Channel[];

export const getChannel = (id: string) => CHANNELS.find((c) => c.id === id);
