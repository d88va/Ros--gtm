// Step 3: Writer (AI). ONE call per channel (plus one repair attempt if the Cut finds problems).
// The AI writes {{tracking_link}} and {{brand}}; code fills them in later. The AI never writes a real URL.
import { NextResponse } from "next/server";
import { HOOK_TYPES, OBJECTIVES, getChannel } from "@/lib/config";
import { runCut } from "@/lib/cut";
import { generateJson } from "@/lib/gemini";
import { readStore, updateStore, type Asset } from "@/lib/store";

const WRITER_SYSTEM = `You are a senior B2B copywriter who writes platform-native posts that read like a person wrote them.
Rules:
- Change the FORM, never the FACTS. Use only facts, numbers and quotes in the brief. Never add a claim, statistic, name or result that is not in the brief.
- Never write a number, percentage or quote that is not in the brief, including in the call to action (no "15-minute", no "3 steps").
- Copy numbers and quotes exactly as given.
- Keep qualifiers and comparison groups exactly as in the source. "after 24 hours" must not become "took longer"; "median" must not become "average"; "teams that replied within 1 hour" must not become "all teams". A number keeps the same qualifier word and the same group of people or things it had in the source.
- Every channel in this run leads with a DIFFERENT proof point, and no sentence or opening phrase may repeat across channels. Write fresh sentences for your channel.
- Never write a real URL. Write the placeholder {{tracking_link}} exactly once, where a link belongs. Use {{brand}} for the brand name.
- No filler such as "excited to share", "game-changer", "in today's world". No ALL CAPS words. No hashtag walls.
- Return JSON only.`;

// How each channel's playbook structure maps onto the three fields: hook, body, cta.
const FIELD_MAP: Record<string, string> = {
  linkedin: `hook = the first line alone: a real hook, one specific claim, number or question taken from the lead proof point, not a topic label. body = the middle, written as SHORT LINES OF ONE SENTENCE EACH (never two sentences on one line): core idea, the lead proof point copied exactly, the so-what. Put a blank line between small groups of 1 to 2 lines. No filler phrases and no throat-clearing. The whole post is under 150 words. cta = the final CTA line containing {{tracking_link}}.`,
  email: `hook = the subject line. body = first line "Preview: <text that adds new information and does not repeat the subject>", then the opener, then exactly 3 bullet lines each starting with "- ", then the proof point copied exactly. cta = the button line containing {{tracking_link}}, then a blank line, then the sign-off.`,
  community: `hook = the opening insight or question to the group (no brand name). body = 2 to 3 short takeaways useful without clicking, then the proof point copied exactly. cta = the soft link line containing {{tracking_link}}, then a blank line, then "Curious what others are seeing."`,
  short_video: `hook = the first script row. Every script row has the form "0-3s | spoken words | on-screen text", with rows for 0-3s (hook), 3-15s (the problem), then at most 3 beats between 15s and 45s, then 45-60s (spoken call to action, without the link). Put each row on its own line. body = all rows after the hook row. cta = "Caption: " plus 1 to 2 lines containing {{tracking_link}}.`,
  whatsapp: `hook = the one-line hook. body = 2 to 3 key points, one line each. cta = the CTA line containing {{tracking_link}}, then a blank line, then "Reply STOP to stop these updates."`,
};

// Models tend to write short, so aim 70% of the way from the minimum to the maximum.
const aim = (min: number, max: number) => Math.round(min + (max - min) * 0.7);

function lengthLine(c: Record<string, unknown>): string {
  if (typeof c.min_spoken_words === "number") return `${c.min_spoken_words} to ${c.max_spoken_words} SPOKEN words in total across all script rows (count only the spoken column). Aim for about ${aim(c.min_spoken_words as number, c.max_spoken_words as number)}.`;
  if (typeof c.min_words === "number") return `${c.min_words} to ${c.max_words} words in total across hook, body and cta. Aim for about ${aim(c.min_words as number, c.max_words as number)}. Too short fails the check just like too long.`;
  return "Keep it concise.";
}

// For "too short" flags, say exactly how many more words to add (using only facts already in the brief).
function shortfallHint(flags: string[]): string {
  for (const f of flags) {
    const m = f.match(/(\d+) (?:spoken )?words?, the minimum is (\d+)|Only (\d+) spoken words\. The minimum is (\d+)/);
    if (m) {
      const have = Number(m[1] ?? m[3]);
      const need = Number(m[2] ?? m[4]);
      return `\n\nLENGTH FIX: you wrote ${have} words and the minimum is ${need}. Write at least ${need + 15} words by expanding the so-what and the explanation of the core idea. Do not add new facts, numbers or claims.`;
    }
  }
  return "";
}

// If the CTA already holds the tracking link and an earlier line repeats it, drop those repeated lines.
// This only deletes a duplicate line; it never adds or rewrites any words.
function dropDuplicateLinkLines(d: Draft): Draft {
  const P = "{{tracking_link}}";
  if (!d.cta.includes(P)) return d;
  const keep = (text: string) => text.split("\n").filter((l) => !l.includes(P)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const body = keep(d.body);
  const hook = d.hook.includes(P) ? d.hook : d.hook; // the hook line is never edited
  return body ? { hook, body, cta: d.cta } : d;
}

type Draft = { hook: string; body: string; cta: string };

// LinkedIn style: one sentence per line, at most 2 lines per paragraph. This only moves line breaks; it never changes a word.
function lineBreakLinkedIn(d: Draft): Draft {
  const sentences = d.body
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .flatMap((l) => l.split(/(?<=[.!?]["”]?)\s+(?=[A-Z"“0-9])/));
  const paragraphs: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) paragraphs.push(sentences.slice(i, i + 2).join("\n"));
  return { ...d, body: paragraphs.join("\n\n") };
}
const shape = (channelId: string, d: Draft): Draft => {
  const x = dropDuplicateLinkLines(d);
  return channelId === "linkedin" ? lineBreakLinkedIn(x) : x;
};

// Models sometimes return a list of lines instead of one string. Join them; never invent text.
const asText = (v: unknown): string => (Array.isArray(v) ? v.map(String).join("\n") : typeof v === "string" ? v : "");
const tidy = (d: Partial<Record<keyof Draft, unknown>>): Draft => ({ hook: asText(d?.hook), body: asText(d?.body), cta: asText(d?.cta) });
const missing = (d: Draft) => (["hook", "body", "cta"] as const).filter((k) => !d[k].trim());

export const maxDuration = 60; // seconds: writing can take a few AI calls

export async function POST(req: Request) {
  try {
    const { channelId } = (await req.json()) as { channelId: string };
    const channel = getChannel(channelId);
    if (!channel) throw new Error("Unknown channel.");

    const store = await readStore();
    const { submission, brief } = store;
    if (!submission || !brief) throw new Error("Build the brief first (step 2).");
    const objective = OBJECTIVES[submission.objective];
    const pick = store.picks.find((p) => p.channelId === channelId);
    const hookType = pick?.hookType ?? channel.allowed_hooks[0];
    const hook = HOOK_TYPES[hookType];
    const template = channel.cta[submission.objective];
    const cadence = submission.cadence?.trim();

    // Each channel leads with its own proof point. This is decided in code from the channel's position in the picks,
    // so parallel writes never clash: channel 1 leads with proof point 1, channel 2 with point 2, and so on.
    const order = store.picks.map((p) => p.channelId);
    const n = brief.proofPoints.length;
    const leadOf = (id: string) => (Math.max(0, order.indexOf(id)) % n);
    const lead = leadOf(channelId);
    const othersLead = order.filter((id) => id !== channelId).map((id) => ({ id, i: leadOf(id) })).filter((o) => o.i !== lead);
    const leadLine = `LEAD PROOF POINT for this channel: number ${lead + 1}. The hook and the first line of the body must be built on it: the first body line states that finding itself (its figure and what it measured), never a general statement about the industry or the topic. ${othersLead.length ? `Other channels already lead with proof point${othersLead.length > 1 ? "s" : ""} ${[...new Set(othersLead.map((o) => o.i + 1))].join(", ")}. Do not lead with those, and do not reuse their wording.` : ""}`;
    const writtenElsewhere = store.assets.filter((a) => a.channelId !== channelId).map((a) => `- ${a.hook.split("\n")[0].slice(0, 120)}`);

    const basePrompt = `Brand: ${submission.brand}
Audience: ${submission.audience}
Objective: ${objective.label}${submission.voice?.trim() ? `\nBRAND VOICE: ${submission.voice.trim()}. This is tone only. It never changes a fact.` : ""}${submission.neverSay?.trim() ? `\nNEVER write this phrase: "${submission.neverSay.trim()}"` : ""}

BRIEF (the only source of facts):
Core idea: ${brief.coreIdea}
Audience pain: ${brief.audiencePain}
Proof points (source quotes are exact sentences from the source):
${brief.proofPoints.map((p, i) => `${i + 1}. ${p.text}  [source quote: "${p.sourceQuote}"]`).join("\n")}

${leadLine}${writtenElsewhere.length ? `\nOpening lines already used by other channels (never repeat these sentences or opening words):\n${writtenElsewhere.join("\n")}` : ""}

CHANNEL: ${channel.name} (${channel.format})
HOOK TYPE for this channel: ${hookType}: ${hook?.pattern}. Other channels in this run use different hook types, so make this hook clearly its own.
STRUCTURE, in this order:
${channel.structure.map((l, i) => `${i + 1}. ${l}`).join("\n")}
"One proof point copied exactly" means: copy the source quote of YOUR LEAD PROOF POINT word for word, unchanged. Never copy a different proof point's quote, because other channels use those.
CTA TEMPLATE: ${template}
Fill the template's slots: {{pain}} = a short phrase for the buyer's pain taken from the brief; {{cta_label}} = a short action label such as "book a walkthrough" or "start your trial" (no numbers); {{content_type}} = what the source is (report, article, post, transcript); {{cadence}} = ${cadence ? `"${cadence}"` : "NOT PROVIDED: rewrite that sentence so it does not mention how often"}; {{tracking_link}} stays exactly as written; {{brand}} stays as the placeholder.
Sign-off for email: "The {{brand}} team". Never invent a person's name.

LENGTH: ${lengthLine(channel.checks)}
LINK: write {{tracking_link}} exactly once in total, and only inside the cta field. Do not put it in hook or body.

FIELD MAPPING: ${FIELD_MAP[channelId] ?? "hook = first line, body = the rest, cta = the call to action."}
Return JSON: { "hook": "...", "body": "...", "cta": "..." }`;

    const otherHooks = store.assets.filter((a) => a.channelId !== channelId).map((a) => a.hook);
    const otherTexts = store.assets.filter((a) => a.channelId !== channelId).map((a) => `${a.hook}\n${a.body}`);
    const check = (d: Draft) => runCut(d, channel, submission.content, { brand: submission.brand, otherHooks, neverSay: submission.neverSay, otherTexts });
    const valid = (d: Draft) => missing(d).length === 0;
    // The lead proof point's numbers must show up in the hook or the first lines of the body (checked here, to steer the repair).
    const leadNums = (brief.proofPoints[lead]?.sourceQuote.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => x.replace(/,/g, ""));
    const leadProblem = (d: Draft) => {
      if (!leadNums.length) return "";
      const bodyLines = d.body.split("\n").filter((l) => l.trim() && !/^preview:/i.test(l.trim()));
      // The lead finding's figure must be in the hook or in the first body line (the first body line may not be a general statement).
      const firstSentence = (bodyLines[0] ?? "").split(/(?<=[.!?])\s+(?=[A-Z"“0-9])/)[0];
      const text = `${d.hook}\n${firstSentence}`.replace(/,/g, "");
      return leadNums.every((x) => text.includes(x)) ? "" : `Lead with proof point ${lead + 1} ("${brief.proofPoints[lead].sourceQuote}"): its figure${leadNums.length > 1 ? "s" : ""} (${leadNums.join(", ")}) must appear in the hook or in the FIRST SENTENCE OF THE BODY, together with what it measured. Do not open the body with a general statement about the topic.`;
    };

    // If a field comes back empty, ask once more (a second attempt, never filler text).
    const t0 = Date.now();
    let draft = shape(channelId, tidy(await generateJson<Draft>(WRITER_SYSTEM, basePrompt)));
    if (!valid(draft)) draft = tidy(await generateJson<Draft>(WRITER_SYSTEM, `${basePrompt}\n\nYour last answer was missing: ${missing(draft).join(", ")}. Return all three fields: hook, body and cta.`));
    if (!valid(draft)) throw new Error(`The writer returned an incomplete draft (missing: ${missing(draft).join(", ")}). Try again.`);
    let flags = check(draft);
    let lp = leadProblem(draft);

    // Up to two repair attempts: the AI is told exactly which checks failed. If problems remain, the flags stay visible.
    for (let attempt = 0; attempt < 3 && (flags.length > 0 || lp) && (attempt < 2 || Date.now() - t0 < 30000); attempt++) {
      const repaired = tidy(
        await generateJson<Draft>(
          WRITER_SYSTEM,
          `${basePrompt}\n\nYOUR PREVIOUS DRAFT:\n${JSON.stringify(draft)}\n\nIT FAILED THESE CHECKS. Fix every one and return the full corrected JSON:\n${[...flags, ...(lp ? [lp] : [])].map((f) => `- ${f}`).join("\n")}${shortfallHint(flags)}`
        )
      );
      if (!valid(repaired)) continue;
      const repairedFlags = check(shape(channelId, repaired));
      const repairedLp = leadProblem(shape(channelId, repaired));
      if (repairedFlags.length + (repairedLp ? 1 : 0) <= flags.length + (lp ? 1 : 0)) {
        draft = shape(channelId, repaired);
        flags = repairedFlags;
        lp = repairedLp;
      }
    }

    const asset: Asset = { channelId, hook: String(draft.hook), body: String(draft.body), cta: String(draft.cta), flags, status: "draft" };
    await updateStore((s) => {
      s.assets = [...s.assets.filter((a) => a.channelId !== channelId), asset];
    });
    return NextResponse.json({ asset });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
