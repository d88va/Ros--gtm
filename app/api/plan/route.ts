// Step 2: Strategist (AI) builds the Brief, then code picks channels, then AI writes a one-line "why" each.
import { NextResponse } from "next/server";
import { OBJECTIVES } from "@/lib/config";
import { generateJson } from "@/lib/gemini";
import { pickChannels } from "@/lib/picker";
import { emptyStore, writeStore, type Brief, type Submission } from "@/lib/store";

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

const STRATEGIST_SYSTEM = `You are a content strategist. You read one piece of source content and extract a brief.
Rules:
- Use ONLY facts, numbers and quotes that appear in the source. Never invent or round anything.
- Every proof point must carry "sourceQuote": a sentence or phrase copied EXACTLY, character for character, from the source.
- Keep numbers exactly as written in the source.
Return JSON only.`;

export async function POST(req: Request) {
  try {
    const sub = (await req.json()) as Submission;
    if (!sub.content?.trim()) throw new Error("Paste the content first.");
    if (!sub.brand?.trim()) throw new Error("Add the brand name.");
    if (!sub.audience?.trim()) throw new Error("Describe the target audience (a role plus an industry).");
    const objective = OBJECTIVES[sub.objective];
    if (!objective) throw new Error("Pick an objective.");

    // 1. Strategist (AI)
    const brief = await generateJson<Brief>(
      STRATEGIST_SYSTEM,
      `Brand: ${sub.brand}
Target audience: ${sub.audience}
Campaign objective: ${objective.label}

SOURCE CONTENT:
"""
${sub.content}
"""

Return JSON with exactly these keys:
{
  "coreIdea": "the ONE core idea of the piece, one or two sentences",
  "proofPoints": [ { "text": "a supporting fact, numbers exactly as in the source", "sourceQuote": "exact copy from the source" } ],
  "audiencePain": "the pain this audience feels that this piece speaks to, grounded in the source",
  "goal": "what the reader should do, matching the objective: ${objective.label}"
}
Give 3 to 5 proof points.`
    );

    // Check in code: drop any proof point whose quote is not in the source.
    const source = norm(sub.content);
    const all = Array.isArray(brief.proofPoints) ? brief.proofPoints : [];
    const kept = all.filter((p) => p?.sourceQuote && source.includes(norm(p.sourceQuote)));
    const dropped = all.length - kept.length;
    if (!brief.coreIdea || kept.length === 0) {
      throw new Error("The strategist could not ground its brief in the source text. Try again.");
    }
    brief.proofPoints = kept;

    // 2. Channel Picker (code)
    const { channels, usedDefault } = pickChannels(sub.audience, sub.objective);

    // 3. One-line "why" per channel (AI). Retries once if an answer is missing; never fills in text itself.
    const askWhy = () =>
      generateJson<{ picks: { channelId: string; why: string }[] }>(
        `You explain channel choices in one plain sentence each. Do not invent facts about the audience beyond what is given. Return JSON only.`,
        `Audience: ${sub.audience}
Objective: ${objective.label}
${usedDefault ? "No channel matched the audience closely, so a default set was used. Say that honestly in the reason." : ""}
For EACH of these channels, write ONE sentence (under 25 words) on why it fits this audience and objective.
Channels: ${channels.map((c) => `${c.id} (${c.name})`).join(", ")}
Return exactly ${channels.length} entries, using the id exactly as written: { "picks": [ { "channelId": "<id>", "why": "<sentence>" } ] }`
      );
    const find = (res: Awaited<ReturnType<typeof askWhy>>, c: (typeof channels)[number]) =>
      res.picks?.find((p) => [c.id, c.name].some((k) => k.toLowerCase() === String(p.channelId).toLowerCase()))?.why;

    let whyRes = await askWhy();
    if (channels.some((c) => !find(whyRes, c))) whyRes = await askWhy();
    const picks = channels.map((c) => {
      const why = find(whyRes, c);
      if (!why) throw new Error(`No reason came back for ${c.name}. Try again.`);
      return { channelId: c.id, why };
    });

    // Save. A new plan clears old drafts.
    await writeStore({ ...emptyStore(), submission: sub, brief, picks });
    return NextResponse.json({ brief, picks, usedDefault, dropped });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
