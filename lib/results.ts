// Turns the raw tracking log into per-channel totals. Plain counting in code. The AI never calculates a metric.
import { getChannel } from "./config";
import type { Click, Lead, Link } from "./store";

export type ResultRow = {
  channelId: string;
  channelName: string;
  code: string;
  slot?: string;
  realClicks: number;
  simulatedClicks: number;
  realLeads: number;
  simulatedLeads: number;
};

export function computeResults(links: Link[], clicks: Click[], leads: Lead[]): ResultRow[] {
  return links.map((l) => ({
    channelId: l.channelId,
    channelName: getChannel(l.channelId)?.name ?? l.channelId,
    code: l.code,
    slot: l.slot,
    realClicks: clicks.filter((c) => c.code === l.code && !c.simulated).length,
    simulatedClicks: clicks.filter((c) => c.code === l.code && c.simulated).length,
    realLeads: leads.filter((x) => x.code === l.code && !x.simulated).length,
    simulatedLeads: leads.filter((x) => x.code === l.code && x.simulated).length,
  }));
}
