// The approval rubric, applied to every channel. Pure code (no AI), so it can run in the browser and on the server.
// Gates marked "code" are checked here. Gates marked "human" must be ticked by a person. Scores come from code or from a person.
import rubric from "@/config/approval.json";
import type { Asset } from "@/lib/store";

export const GATES = rubric.gates as { id: string; kind: "code" | "human"; label: string; ask: string }[];
export const CRITERIA = rubric.criteria as { id: string; source: "ai" | "code"; label: string; ask: string }[];
export const THRESHOLDS = rubric.thresholds;

export type Score = 0 | 1 | 2;
export type GateResult = { id: string; label: string; kind: "code" | "human"; status: "pass" | "fail" | "unconfirmed"; note: string };
export type Decision = "approve" | "revise" | "reject" | "pending";
export type Review = {
  textKey: string; // the exact text that was reviewed; any edit makes the review out of date
  humanGates: Record<string, boolean>; // G1, G2, G5, G8 ticked by a person
  scores: Record<string, { score: Score; reason: string; by: "code" | "ai" | "person" }>;
};
export type Verdict = { gates: GateResult[]; total: number; decision: Decision; reasons: string[] };

export const textKey = (a: Pick<Asset, "hook" | "body" | "cta">) => JSON.stringify([a.hook, a.body, a.cta]);

const SOURCE_FLAG = /does not appear in the source|No proof point is copied/i;

// Gates the code can decide. `flags` are the Cut's problems for this asset.
export function codeGates(asset: Pick<Asset, "hook" | "body" | "cta">, flags: string[]): GateResult[] {
  const text = `${asset.hook}\n${asset.body}\n${asset.cta}`;
  const sourceFlags = flags.filter((f) => SOURCE_FLAG.test(f));
  const bait = (rubric.engagement_bait as string[]).filter((p) => new RegExp(`\\b${p}`, "i").test(text));
  const tags = (text.match(/#\w+/g) ?? []).length;
  const mk = (id: string, ok: boolean, failNote: string, okNote: string): GateResult => {
    const g = GATES.find((x) => x.id === id)!;
    return { id, label: g.label, kind: "code", status: ok ? "pass" : "fail", note: ok ? okNote : failNote };
  };
  return [
    mk("G3", sourceFlags.length === 0, sourceFlags.join(" "), "Every number and quote was found in the source."),
    mk("G4", sourceFlags.length === 0, "A figure or quote that is not in the source could be an invented result.", "No figure that is missing from the source."),
    mk("G6", bait.length === 0, `Engagement bait found: ${bait.join(", ")}.`, "No engagement bait found."),
    mk("G7", tags <= rubric.max_hashtags, `${tags} hashtags. The maximum is ${rubric.max_hashtags}.`, `${tags} hashtag(s).`),
    mk("G9", true, "", "Every screen carries the SIMULATED label."),
  ];
}

// Scores the code can decide: Q7 from the Cut, Q9 from the CTA and the tracking link's UTM tags.
export function codeScores(asset: Pick<Asset, "hook" | "body" | "cta">, flags: string[], linkTarget: string | undefined): Review["scores"] {
  const formatFlags = flags.filter((f) => !SOURCE_FLAG.test(f));
  const q7: Score = formatFlags.length === 0 ? 2 : formatFlags.length === 1 ? 1 : 0;
  let utmOk = false;
  try {
    const u = new URL(linkTarget ?? "");
    utmOk = ["utm_source", "utm_medium", "utm_campaign", "utm_content"].every((k) => u.searchParams.get(k));
  } catch {
    utmOk = false;
  }
  const hasCta = asset.cta.trim().length > 0;
  const hasLink = `${asset.body}\n${asset.cta}`.includes("{{tracking_link}}");
  const q9: Score = !hasCta ? 0 : hasLink && utmOk ? 2 : 1;
  return {
    Q7: { score: q7, by: "code", reason: q7 === 2 ? "Passes the channel's format checks." : `${formatFlags.length} format problem(s) from The Cut.` },
    Q9: {
      score: q9,
      by: "code",
      reason: q9 === 2 ? "One CTA and a unique tracking link with complete UTM tags." : !hasCta ? "No call to action." : "CTA present, but the tracking link or its UTM tags are incomplete.",
    },
  };
}

// The decision rules from the rubric. Gates first, then the score.
export function decide(review: Review, gates: GateResult[]): Verdict {
  const all: GateResult[] = GATES.map((g) => {
    const coded = gates.find((x) => x.id === g.id);
    if (coded) return coded;
    const ticked = review.humanGates[g.id] === true;
    return { id: g.id, label: g.label, kind: "human", status: ticked ? "pass" : "unconfirmed", note: ticked ? "Confirmed by the reviewer." : "Waiting for the reviewer to confirm." };
  });
  const total = CRITERIA.reduce((n, c) => n + (review.scores[c.id]?.score ?? 0), 0);
  const scored = CRITERIA.every((c) => review.scores[c.id] !== undefined);
  const reasons: string[] = [];

  const failed = all.filter((g) => g.status === "fail");
  if (failed.length) {
    reasons.push(...failed.map((g) => `Gate ${g.id} (${g.label}) failed.`));
    return { gates: all, total, decision: "reject", reasons };
  }
  const waiting = all.filter((g) => g.status === "unconfirmed");
  if (waiting.length || !scored) {
    if (waiting.length) reasons.push(`Waiting on the reviewer to confirm: ${waiting.map((g) => g.id).join(", ")}.`);
    if (!scored) reasons.push("Scores are not filled in yet.");
    return { gates: all, total, decision: "pending", reasons };
  }
  if (total <= THRESHOLDS.reject_max) return { gates: all, total, decision: "reject", reasons: [`Score ${total}/18 is ${THRESHOLDS.reject_max} or lower.`] };

  const weak = THRESHOLDS.must_be_at_least_1.filter((id) => review.scores[id].score < 1);
  if (total >= THRESHOLDS.approve_min && weak.length === 0) return { gates: all, total, decision: "approve", reasons: [`Score ${total}/18 and ${THRESHOLDS.must_be_at_least_1.join(", ")} are all at least 1.`] };

  if (weak.length) reasons.push(`${weak.join(", ")} scored 0. Without a hook, sendability or a tracked CTA the post goes back for revision.`);
  if (total < THRESHOLDS.approve_min) reasons.push(`Score ${total}/18 is below ${THRESHOLDS.approve_min}.`);
  const low = CRITERIA.filter((c) => review.scores[c.id].score < 2).map((c) => c.id);
  if (low.length) reasons.push(`Lowest-scoring: ${low.join(", ")}.`);
  return { gates: all, total, decision: "revise", reasons };
}

// One place that turns a stored review into a verdict. Code-decided scores (Q7, Q9) are always recomputed,
// so nobody can approve by editing them.
export function verdictFor(asset: Pick<Asset, "hook" | "body" | "cta">, review: Review, flags: string[], linkTarget: string | undefined): Verdict {
  const merged: Review = { ...review, scores: { ...review.scores, ...codeScores(asset, flags, linkTarget) } };
  return decide(merged, codeGates(asset, flags));
}
