// Step 2: Strategist (AI) builds the Brief. Then CODE picks channels, assigns hook types, writes the "why", and creates tracking links.
import { NextResponse } from "next/server";
import { OBJECTIVES } from "@/lib/config";
import { generateJson } from "@/lib/gemini";
import { assignHooks } from "@/lib/hooks";
import { pickChannels } from "@/lib/picker";
import { campaignSlug } from "@/lib/render";
import { randomBytes } from "crypto";
import { emptyStore, writeStore, type Brief, type Link, type Submission } from "@/lib/store";

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

const STRATEGIST_SYSTEM = `You are a content strategist. You read one piece of source content and extract a brief.
Rules:
- Use ONLY facts, numbers and quotes that appear in the source. Never invent or round anything.
- Each "sourceQuote" must be ONE COMPLETE sentence of at least 6 words, copied word for word.
- Every proof point must carry "sourceQuote": a sentence or phrase copied EXACTLY, character for character, from the source.
- Keep numbers exactly as written in the source.
- Return ONLY proof points that contain a number, a named finding, or a direct quote. Drop teasers and vague lines (for example "download the report to learn more", "this changes everything", "the results may surprise you").
- Give every proof point a "kind": "number" (it contains a figure), "finding" (a named, specific result stated in the source) or "quote" (someone's words in quotation marks in the source).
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
Campaign objective: ${objective.label}${sub.contentType ? `\nThe source is a ${sub.contentType}.` : ""}

SOURCE CONTENT:
"""
${sub.content}
"""

Return JSON with exactly these keys:
{
  "coreIdea": "the ONE core idea of the piece, one or two sentences",
  "proofPoints": [ { "text": "a supporting fact, numbers exactly as in the source", "sourceQuote": "exact copy from the source", "kind": "number | finding | quote" } ],
  "audiencePain": "the pain this audience feels that this piece speaks to, grounded in the source",
  "goal": "what the reader should do, matching the objective: ${objective.label}"
}
Give 3 to 5 proof points, each with a number, a named finding or a direct quote.`
    );

    // Check in code: drop any proof point whose quote is not in the source.
    const source = norm(sub.content);
    const all = Array.isArray(brief.proofPoints) ? brief.proofPoints : [];
    // Keep a proof point only if its quote is in the source AND it is not a teaser: it must hold a number or a quotation,
    // or be a named finding that is not a "learn more" style line. This check is in code, not left to the AI.
    const TEASER = /\b(learn more|find out|discover|download|read on|read more|see how|click|sign up|subscribe|you won'?t believe|may surprise you|changes everything)\b/i;
    const hasSubstance = (p: { text: string; sourceQuote: string; kind?: string }) =>
      /\d/.test(p.sourceQuote) || /["“”]/.test(p.sourceQuote) || (p.kind === "finding" && !TEASER.test(p.sourceQuote) && !TEASER.test(p.text));
    const kept = all.filter((p) => p?.sourceQuote && source.includes(norm(p.sourceQuote)) && hasSubstance(p)).map(({ text, sourceQuote }) => ({ text, sourceQuote }));
    const dropped = all.length - kept.length;
    if (!brief.coreIdea || kept.length === 0) {
      throw new Error("The strategist could not ground its brief in the source text. Try again.");
    }
    brief.proofPoints = kept;

    // 2. Channel Picker (code, v2 playbook scores) and a different hook type for each channel (code)
    const exclude = Array.isArray(sub.exclude) ? sub.exclude : [];
    const picked = pickChannels(sub.audience, sub.objective, sub.content, exclude);
    if (picked.channels.length === 0) throw new Error("You excluded every channel. Open More options and leave at least one channel in.");
    const hooks = assignHooks(picked.channels, sub.objective);

    // 3. "Why this channel": the playbook's reason template, filled by code (no AI, so it can't invent anything)
    const goalWords: Record<string, string> = { leads: "leads", awareness: "awareness", list: "a growing owned list" };
    const picks = picked.channels.map((c) => ({
      channelId: c.id,
      hookType: hooks.byChannel[c.id],
      why: c.reason_template.replaceAll("{{audience}}", sub.audience).replaceAll("{{objective}}", goalWords[sub.objective] ?? objective.label),
    }));

    // 4. One tracking link per picked channel, with UTM tags, created now so the AI can write {{tracking_link}}
    const origin = process.env.BASE_URL || new URL(req.url).origin;
    let base: URL;
    try {
      base = new URL(sub.sourceUrl?.trim() || `${origin}/landing`);
    } catch {
      throw new Error("The link to the original content is not a valid web address.");
    }
    const slug = campaignSlug(sub.content, sub.brand);
    const links: Link[] = picked.channels.map((c) => {
      const target = new URL(base);
      target.searchParams.set("utm_source", c.utm.source);
      target.searchParams.set("utm_medium", c.utm.medium);
      target.searchParams.set("utm_campaign", slug);
      target.searchParams.set("utm_content", sub.objective);
      return { code: randomBytes(4).toString("hex"), channelId: c.id, targetUrl: target.toString() };
    });

    // Save. A new plan clears old drafts and links.
    await writeStore({ ...emptyStore(), submission: sub, brief, picks, links });
    return NextResponse.json({
      brief,
      picks,
      dropped,
      noAudienceMatch: picked.noAudienceMatch,
      hooksRepeat: !hooks.allDistinct,
      links: links.map((l) => ({ channelId: l.channelId, code: l.code, url: `${origin}/r/${l.code}` })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
