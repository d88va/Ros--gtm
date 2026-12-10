// Publisher (SIMULATED). For each approved asset: a tracking code and link, plus a suggested posting slot.
// Nothing is posted anywhere. No platform API is ever called.
import { NextResponse } from "next/server";
import { getChannel } from "@/lib/config";
import { updateStore, type Link } from "@/lib/store";

// Simple rule: one post per weekday starting tomorrow (India time), at a typical time for each channel.
const POST_TIME: Record<string, string> = { linkedin: "09:00", email: "08:30", short_video: "18:00", community: "11:00", whatsapp: "12:00" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function slotFor(index: number, channelId: string): string {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000); // India time, read with UTC getters
  let added = 0;
  while (added <= index) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) added++;
  }
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${POST_TIME[channelId] ?? "10:00"} IST`;
}

export async function POST(req: Request) {
  try {
    const origin = process.env.BASE_URL || new URL(req.url).origin;
    let rows: unknown[] = [];
    let review = "";

    await updateStore((s) => {
      // Playbook rule: only picked (and approved) channels appear, in the playbook's sequence order, with the days compressed.
      const approved = s.assets
        .filter((a) => a.status === "approved")
        .sort((a, b) => (getChannel(a.channelId)?.sequence_day ?? 99) - (getChannel(b.channelId)?.sequence_day ?? 99));
      if (approved.length === 0) throw new Error("Approve at least one draft first.");

      approved.forEach((asset, i) => {
        const link = s.links.find((l) => l.channelId === asset.channelId);
        if (!link) throw new Error("A tracking link is missing. Build the brief again from step 1.");
        link.slot = slotFor(i, asset.channelId);
      });
      review = slotFor(approved.length + 2, "linkedin").replace(/, \d\d:\d\d IST/, "");

      rows = approved.map((asset) => {
        const link = s.links.find((l) => l.channelId === asset.channelId) as Link;
        const channel = getChannel(asset.channelId)!;
        return {
          channelId: asset.channelId,
          channelName: channel.name,
          slot: link.slot,
          code: link.code,
          url: `${origin}/r/${link.code}`,
          targetUrl: link.targetUrl,
          requiresOptIn: channel.requires_opt_in,
          labels: channel.labels,
        };
      });
    });
    return NextResponse.json({ rows, review });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });
  }
}
