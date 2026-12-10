// Gives each channel in a run a DIFFERENT hook type (playbook rule). Plain code.
import { HOOK_TYPES, type Channel } from "./config";

// Which hook types an objective prefers, best first.
const PRIORITY: Record<string, string[]> = {
  leads: ["pain", "stat", "before_after", "question", "contrarian", "gain"],
  awareness: ["contrarian", "stat", "before_after", "question", "pain", "gain"],
  list: ["gain", "question", "stat", "before_after", "contrarian", "pain"],
};

function candidates(channel: Channel, objective: string, strict = true): string[] {
  const fitsChannel = (t: string) => {
    const only = HOOK_TYPES[t]?.channels_only;
    return !only || only.includes(channel.id);
  };
  const allowed = channel.allowed_hooks.filter(fitsChannel);
  const forObjective = allowed.filter((t) => HOOK_TYPES[t]?.objectives.includes(objective));
  const list = strict && forObjective.length > 0 ? forObjective : allowed; // none fit the objective: use the channel's own list
  const pri = PRIORITY[objective] ?? [];
  return [...list].sort((a, b) => pri.indexOf(a) - pri.indexOf(b));
}

export type HookAssignment = { byChannel: Record<string, string>; allDistinct: boolean; relaxed: boolean };

// Find the all-different assignment with the best (lowest) preference rank, or null if none exists.
function search(channels: Channel[], objective: string, strict: boolean): string[] | null {
  const options = channels.map((c) => candidates(c, objective, strict));
  let best: string[] | null = null;
  let bestCost = Infinity;
  const walk = (i: number, chosen: string[], cost: number) => {
    if (cost >= bestCost) return;
    if (i === channels.length) {
      best = [...chosen];
      bestCost = cost;
      return;
    }
    options[i].forEach((t, rank) => {
      if (!chosen.includes(t)) walk(i + 1, [...chosen, t], cost + rank);
    });
  };
  walk(0, [], 0);
  return best;
}

export function assignHooks(channels: Channel[], objective: string): HookAssignment {
  // 1. Prefer hook types that fit the objective. 2. If that can't make them all different, allow each channel's full list.
  for (const strict of [true, false]) {
    const found = search(channels, objective, strict);
    if (found) {
      const byChannel: Record<string, string> = {};
      channels.forEach((c, i) => (byChannel[c.id] = found[i]));
      return { byChannel, allDistinct: true, relaxed: !strict };
    }
  }
  // 3. Still impossible: each channel's top choice, and say they repeat.
  const byChannel: Record<string, string> = {};
  channels.forEach((c) => (byChannel[c.id] = candidates(c, objective, false)[0]));
  return { byChannel, allDistinct: false, relaxed: true };
}
