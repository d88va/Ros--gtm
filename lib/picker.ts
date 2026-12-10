// Channel Picker. Plain code, no AI. Scores follow the v2 playbook: base score for the objective,
// plus audience keyword bonuses, minus penalties. Top 3, plus a 4th if it is within 1 point of the 3rd.
import { CHANNELS, SELECTION, type Channel } from "./config";

export type PickResult = {
  channels: Channel[];
  noAudienceMatch: boolean; // no audience keyword matched any channel bonus
  scores: Record<string, number>;
};

// Rough check for content that is mostly tables or legal text (short video is a poor fit for it).
function mostlyTablesOrLegal(content: string): boolean {
  const lines = content.split("\n").filter((l) => l.trim());
  if (lines.length === 0) return false;
  const tableLines = lines.filter((l) => l.trim().startsWith("|")).length;
  const legalWords = (content.match(/\b(hereinafter|whereas|pursuant|notwithstanding|indemnif\w+|clause)\b/gi) ?? []).length;
  return tableLines / lines.length > 0.3 || legalWords >= 5;
}

export function pickChannels(audience: string, objective: string, content: string, exclude: string[] = []): PickResult {
  const text = audience.toLowerCase();
  let anyBonus = false;

  const scores: Record<string, number> = {};
  for (const channel of CHANNELS) scores[channel.id] = SELECTION.base_scores[channel.id]?.[objective] ?? 0;

  for (const b of SELECTION.audience_bonuses) {
    if (b.keywords.some((k) => text.includes(k.toLowerCase()))) {
      scores[b.channel] = (scores[b.channel] ?? 0) + b.add;
      anyBonus = true;
    }
  }
  for (const p of SELECTION.penalties) {
    if (p.condition === "content_mostly_tables_or_legal" && mostlyTablesOrLegal(content)) {
      scores[p.channel] = (scores[p.channel] ?? 0) + p.add;
    }
  }

  const order = SELECTION.tie_break_order;
  const ranked = CHANNELS.filter((c) => !exclude.includes(c.id))
    .sort((a, b) => scores[b.id] - scores[a.id] || order.indexOf(a.id) - order.indexOf(b.id));

  const { top_n, include_4th_if_within } = SELECTION.pick;
  const picked = ranked.slice(0, top_n);
  const fourth = ranked[top_n];
  if (picked.length === top_n && fourth && scores[picked[top_n - 1].id] - scores[fourth.id] <= include_4th_if_within) picked.push(fourth);

  // Show in the playbook's posting sequence order.
  picked.sort((a, b) => a.sequence_day - b.sequence_day);
  return { channels: picked, noAudienceMatch: !anyBonus, scores };
}
