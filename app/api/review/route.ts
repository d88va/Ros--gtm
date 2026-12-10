// The approval review. Applies the rubric in config/approval.json to one asset.
// "suggest": code checks the gates and code-scored criteria, and the AI suggests the other scores (with a short reason each).
// "save": the reviewer ticks the human gates and can change any suggested score. The decision is computed by code.
// The AI only suggests scores. It never sets a decision, and approving still takes a person clicking Approve.
import { NextResponse } from "next/server";
import { getChannel } from "@/lib/config";
import { runCut } from "@/lib/cut";
import { generateJson } from "@/lib/gemini";
import { resolveText } from "@/lib/render";
import { CRITERIA, THRESHOLDS, codeScores, textKey, verdictFor, type Review, type Score } from "@/lib/review";
import { readStore, updateStore, type Asset } from "@/lib/store";

export async function GET() {
  const s = await readStore();
  return NextResponse.json({ log: s.approvalLog });
}

const AI_IDS = CRITERIA.filter((c) => c.source === "ai").map((c) => c.id);
const isScore = (n: unknown): n is Score => n === 0 || n === 1 || n === 2;

export async function POST(req: Request) {
  try {
    const { channelId, action, humanGates, scores } = (await req.json()) as {
      channelId: string;
      action: "suggest" | "save";
      humanGates?: Record<string, boolean>;
      scores?: Record<string, number>;
    };
    const channel = getChannel(channelId);
    if (!channel) throw new Error("Unknown channel.");
    const store = await readStore();
    const existing = store.assets.find((a) => a.channelId === channelId);
    const sub = store.submission;
    if (!existing || !sub) throw new Error("There is no draft for this channel yet.");

    const linkTarget = store.links.find((l) => l.channelId === channelId)?.targetUrl;
    const flags = runCut(existing, channel, sub.content, {
      brand: sub.brand,
      neverSay: sub.neverSay,
      otherHooks: store.assets.filter((a) => a.channelId !== channelId).map((a) => a.hook),
      otherTexts: store.assets.filter((a) => a.channelId !== channelId).map((a) => `${a.hook}\n${a.body}`),
    });
    const key = textKey(existing);
    let review: Review;

    if (action === "suggest") {
      const draft = resolveText(`${existing.hook}\n\n${existing.body}\n\n${existing.cta}`, sub.brand, "(tracking link)");
      const out = await generateJson<Record<string, { score: number; reason: string }>>(
        "You review marketing drafts against a rubric. You only score. You never rewrite the draft, invent facts, or calculate any metric. Return JSON only.",
        `Channel: ${channel.name}\nAudience: ${sub.audience}\nObjective: ${sub.objective}\n\nDRAFT:\n${draft}\n\nSOURCE (for the faithfulness score only):\n${sub.content.slice(0, 6000)}\n\n` +
          `Score each criterion 0, 1 or 2 using its scale. Give a reason of 20 words or fewer for each, quoting no numbers that are not in the draft.\n` +
          CRITERIA.filter((c) => c.source === "ai").map((c) => `${c.id} ${c.label}: ${c.ask}`).join("\n") +
          `\n\nReturn an object keyed by ${AI_IDS.join(", ")}, each value {"score": 0|1|2, "reason": "..."}.`
      );
      const aiScores: Review["scores"] = {};
      for (const id of AI_IDS) {
        const v = out?.[id];
        if (!v || !isScore(v.score) || typeof v.reason !== "string") throw new Error(`The reviewer AI did not return a score for ${id}. Try again.`);
        aiScores[id] = { score: v.score, reason: v.reason.trim(), by: "ai" };
      }
      review = { textKey: key, humanGates: {}, scores: { ...aiScores, ...codeScores(existing, flags, linkTarget) } };
    } else {
      if (!existing.review || existing.review.textKey !== key) throw new Error("This draft changed since it was reviewed. Ask for a new review.");
      review = { ...existing.review, humanGates: { ...(humanGates ?? {}) }, scores: { ...existing.review.scores } };
      for (const [id, n] of Object.entries(scores ?? {})) {
        const prev = review.scores[id];
        if (!prev || prev.by === "code" || !isScore(n)) continue; // code-scored criteria can't be changed by hand
        if (n !== prev.score) review.scores[id] = { score: n, reason: "Changed by the reviewer.", by: "person" };
      }
    }

    const verdict = verdictFor(existing, review, flags, linkTarget);
    const asset: Asset = { ...existing, review, flags };
    let escalate = false;
    if (action === "save") {
      if (verdict.decision === "revise" && !(asset.revisionKeys ?? []).includes(key)) asset.revisionKeys = [...(asset.revisionKeys ?? []), key];
      escalate = verdict.decision === "revise" && (asset.revisionKeys ?? []).length >= THRESHOLDS.escalate_after_revisions;
    }

    await updateStore((s) => {
      s.assets = s.assets.map((a) => (a.channelId === channelId ? asset : a));
      if (action === "save" && verdict.decision !== "pending") {
        s.approvalLog.push({
          assetId: `${channelId}-${key.length.toString(36)}${(s.approvalLog.length + 1).toString(36)}`,
          channelId,
          reviewer: "Human reviewer",
          gates: verdict.gates.map((g) => `${g.id}:${g.status}`).join(" "),
          scores: Object.fromEntries(CRITERIA.map((c) => [c.id, review.scores[c.id].score])),
          total: verdict.total,
          decision: verdict.decision,
          reason: verdict.reasons.join(" "),
          date: new Date().toISOString().slice(0, 10),
        });
      }
    });
    return NextResponse.json({ asset, verdict, escalate });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });
  }
}
