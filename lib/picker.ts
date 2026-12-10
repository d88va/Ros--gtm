// Channel Picker. Plain code, no AI. Scores each channel, picks the top 3.
import { CHANNELS, type Channel } from "./config";

export type PickResult = { channels: Channel[]; usedDefault: boolean };

const DEFAULT_IDS = ["linkedin", "email", "short_video"];

export function pickChannels(audience: string, objective: string): PickResult {
  const text = audience.toLowerCase();

  const scored = CHANNELS.map((channel, index) => {
    const tagHits = channel.audience_tags.filter((tag) => text.includes(tag.toLowerCase())).length;
    // best_for_objectives is ordered: first = strongest fit (3 points), then 2, then 1.
    const rank = channel.best_for_objectives.indexOf(objective);
    const objectiveFit = rank === -1 ? 0 : Math.max(1, 3 - rank);
    // Audience match is capped at 3 so it can't drown out the objective.
    return { channel, index, tagHits, score: Math.min(tagHits, 3) + objectiveFit };
  });

  // Nothing in the audience matched any channel's tags: use the default trio and say so.
  if (scored.every((s) => s.tagHits === 0)) {
    const channels = DEFAULT_IDS.map((id) => CHANNELS.find((c) => c.id === id)).filter(
      (c): c is Channel => Boolean(c)
    );
    return { channels, usedDefault: true };
  }

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return { channels: scored.slice(0, 3).map((s) => s.channel), usedDefault: false };
}
