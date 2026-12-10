// The Cut. Plain code, no AI. Returns plain-English problems; an empty list means the asset can be approved.
// Rules come from config/playbook.json (global_checks plus each channel's checks).
import { GLOBAL, type Channel } from "./config";

type Draft = { hook: string; body: string; cta: string };
type Ctx = { brand: string; otherHooks: string[]; neverSay?: string; otherTexts?: string[] }; // otherTexts: hook + body of the other channels' drafts

const norm = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
const numbersIn = (s: string) => (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.$/, ""));
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const STOP = new Set("the a an and or of to in on for is are was were your you it this that with as at by be how what do does not no if".split(" "));
const tokens = (s: string) => (s.toLowerCase().match(/[a-z0-9%']+/g) ?? []).filter((w) => !STOP.has(w));

// Word overlap between two lines: shared words divided by all distinct words (0 to 1).
function overlap(a: string, b: string): number {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let shared = 0;
  A.forEach((w) => B.has(w) && shared++);
  return shared / (A.size + B.size - shared);
}

// ---- Helpers for the cross-channel repeat check and the number-context check ----
const sentencesOf = (t: string): string[] =>
  t
    .replace(/\{\{tracking_link\}\}/g, "")
    .replace(/\b\d+\s*-\s*\d+\s*s\b/gi, "")
    .split(/\n+|\|/)
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z"“])/))
    .map((x) => x.replace(/^\s*(?:[-•*]\s+|preview:\s*)/i, "").trim())
    .filter(Boolean);
const openingOf = (sentence: string) => (norm(sentence).match(/[a-z0-9%']+/g) ?? []).slice(0, 4).join(" ");

const QUALIFIERS = new Set("after before within under over above below more less least most about around nearly almost only just median average than".split(" "));
const words = (s: string) => (s.toLowerCase().match(/[a-z]+|\d[\d,]*(?:\.\d+)?/g) ?? []).map((w) => w.replace(/,/g, ""));
const contentWords = (ws: string[]) => ws.filter((w) => /^[a-z]{3,}$/.test(w) && !STOP.has(w));

// Does a number sit in the draft with the same qualifiers and the same group of things as in the source?
// Returns a short explanation when it does not, else null.
function numberContextProblem(n: string, draftText: string, source: string): string | null {
  const dw = words(draftText);
  const sw = words(source);
  const where = (ws: string[]) => ws.flatMap((w, i) => (w === n ? [i] : []));
  const dIdx = where(dw);
  const sIdx = where(sw);
  if (!dIdx.length || !sIdx.length) return null; // a number missing from the source is flagged elsewhere
  const around = (ws: string[], i: number, before: number, after: number) => [...ws.slice(Math.max(0, i - before), i), ...ws.slice(i + 1, i + 1 + after)];
  const sourceWide = new Set(sIdx.flatMap((i) => around(sw, i, 6, 6)));
  let problem = "";
  for (const i of dIdx) {
    const near = around(dw, i, 4, 4);
    const wide = around(dw, i, 8, 8);
    // 1) A qualifier next to the number in the draft must also sit near it in the source ("after 24 hours" must not become "within" or "longer than").
    const badQ = near.find((w) => QUALIFIERS.has(w) && !sourceWide.has(w));
    // 2) A qualifier right before the number in the source must survive in the draft.
    const lost = sIdx.every((j) => around(sw, j, 2, 0).some((q) => QUALIFIERS.has(q) && !wide.includes(q)));
    // 3) Most of the descriptive words around the number should also appear near it in the source.
    const ctx = contentWords(near);
    const weak = ctx.length >= 3 && ctx.filter((w) => sourceWide.has(w)).length / ctx.length < 0.5;
    if (!badQ && !lost && !weak) return null; // at least one use of the number is faithful
    problem = badQ ? `the word "${badQ}" next to it is not there in the source` : lost ? "a qualifier that the source puts in front of it was dropped" : "the words around it do not match what the source says about it";
  }
  return problem || null;
}

export const TRACKING_PLACEHOLDER = "{{tracking_link}}";

export function runCut(asset: Draft, channel: Channel, source: string, ctx: Ctx): string[] {
  const flags: string[] = [];
  const c = channel.checks;
  const num = (k: string) => (typeof c[k] === "number" ? (c[k] as number) : undefined);

  const raw = `${asset.hook}\n${asset.body}\n${asset.cta}`;
  const linkCount = raw.split(TRACKING_PLACEHOLDER).length - 1;
  // Text with the brand filled in and the link removed. Link codes are not content, so they are never number-checked.
  const text = raw.replaceAll("{{brand}}", ctx.brand).replaceAll(TRACKING_PLACEHOLDER, "");
  const lower = text.toLowerCase();
  const sourceNorm = norm(source);

  // ---- Global checks ----
  // Exactly one tracking link.
  if (linkCount !== 1) flags.push(`There must be exactly one tracking link, and this has ${linkCount}.`);
  const unfilled = [...new Set(text.match(/\{\{[^}]+\}\}/g) ?? [])];
  for (const u of unfilled) flags.push(`An unfilled placeholder is left in the text: ${u}`);

  // Numbers must appear in the source (script time marks like 0-3s are not content).
  const sourceNumbers = new Set(numbersIn(source));
  const forNumbers = text.replace(/\b\d+\s*-\s*\d+\s*s\b/gi, "").replace(/^\s*\d{1,2}[.)]\s+/gm, ""); // script time marks and "1." list markers are not content figures
  for (const n of new Set(numbersIn(forNumbers))) {
    if (!sourceNumbers.has(n)) flags.push(`The number "${n}" does not appear in the source content.`);
  }

  // Each number must keep its qualifiers and its comparison group from the source.
  const forContext = forNumbers.replace(/\b[A-Za-z]+\d[A-Za-z0-9]*\b/g, " "); // letters-with-digits words like "B2B" are not figures
  for (const n of new Set(numbersIn(forContext))) {
    if (!sourceNumbers.has(n)) continue;
    const why = numberContextProblem(n, forContext, source);
    if (why) flags.push(`The number "${n}" is used in a different context than in the source: ${why}. Keep qualifiers like "after" or "median" and the group it describes exactly as in the source.`);
  }

  // Quoted text must appear in the source.
  for (const m of text.matchAll(/["“]([^"“”]{3,}?)["”]/g)) {
    if (!sourceNorm.includes(norm(m[1]))) flags.push(`The quoted text "${m[1]}" does not appear in the source content.`);
  }

  // Banned phrases (global, then this channel's extras).
  const banned = [...GLOBAL.banned_phrases, ...((c.extra_banned_phrases as string[]) ?? []), ...((c.banned_phrases as string[]) ?? []), ...(ctx.neverSay?.trim() ? [ctx.neverSay.trim()] : [])];
  for (const phrase of new Set(banned)) {
    if (lower.includes(phrase.toLowerCase())) flags.push(`Banned phrase: "${phrase}".`);
  }

  // Spam patterns.
  const bangs = (text.match(/!/g) ?? []).length;
  if (bangs > 3) flags.push(`Spammy: ${bangs} exclamation marks (the limit is 3).`);

  // ALL CAPS words (the brand name and text this channel requires are exempt).
  const exempt = [ctx.brand, typeof c.requires_text === "string" ? c.requires_text : "", "SIMULATED"].filter(Boolean);
  let capsText = text;
  for (const e of exempt) capsText = capsText.split(e).join(" ");
  const caps = [...new Set(capsText.match(new RegExp(`\\b[A-Z]{${GLOBAL.no_all_caps_words_min_length},}\\b`, "g")) ?? [])];
  for (const w of caps) flags.push(`Spammy: the word "${w}" is in ALL CAPS.`);

  // Hook must differ from the other channels' hooks.
  for (const other of ctx.otherHooks) {
    if (other && overlap(asset.hook, other) > GLOBAL.hook_max_word_overlap) {
      flags.push(`The hook is too close to another channel's hook ("${other.slice(0, 50)}"). Each channel needs its own hook.`);
      break;
    }
  }

  // The first body sentence must add something, not repeat the hook.
  const firstBody = sentencesOf(asset.body)[0];
  if (firstBody && wordCount(firstBody) >= 5 && overlap(asset.hook, firstBody) >= 0.7) flags.push("The first line of the body repeats the hook. Say something new.");

  // No sentence or opening phrase may repeat across channels.
  if (ctx.otherTexts?.length) {
    const mine = sentencesOf(`${asset.hook}\n${asset.body}`);
    const theirs = ctx.otherTexts.flatMap(sentencesOf);
    const theirOpenings = new Set(ctx.otherTexts.flatMap((t) => { const ss = sentencesOf(t); return ss.length ? [openingOf(ss[0]), ss[1] ? openingOf(ss[1]) : ""] : []; }).filter(Boolean));
    const repeated = mine.find((m) => wordCount(m) >= 5 && theirs.some((t) => wordCount(t) >= 5 && overlap(m, t) >= 0.8));
    if (repeated) flags.push(`This sentence also appears in another channel's draft: "${repeated.slice(0, 70)}". Each channel needs its own wording.`);
    else {
      const myOpenings = [mine[0], mine[1]].filter(Boolean).map(openingOf);
      const same = myOpenings.find((o) => o && theirOpenings.has(o));
      if (same) flags.push(`This opening phrase ("${same}…") is also used by another channel. Start differently.`);
    }
  }

  // CTA present.
  if (!asset.cta.trim()) flags.push("The call to action is missing.");

  // ---- This channel's checks ----
  const words = wordCount(text);
  const minW = num("min_words");
  const maxW = num("max_words");
  if (minW !== undefined && words < minW) flags.push(`Too short for ${channel.name}: ${words} words, the minimum is ${minW}.`);
  if (maxW !== undefined && words > maxW) flags.push(`Too long for ${channel.name}: ${words} words, the maximum is ${maxW}.`);

  const firstMax = num("first_line_max_words");
  if (firstMax !== undefined && wordCount(asset.hook) > firstMax) {
    flags.push(`The first line is ${wordCount(asset.hook)} words. The maximum is ${firstMax}.`);
  }

  const maxLines = num("max_lines_per_paragraph");
  if (maxLines !== undefined) {
    asset.body.split(/\n\s*\n/).forEach((p) => {
      const lines = p.split("\n").filter((l) => l.trim()).length;
      if (lines > maxLines) flags.push(`A paragraph has ${lines} lines. The maximum is ${maxLines}.`);
    });
  }

  // One sentence per line (LinkedIn style).
  const perLine = num("max_sentences_per_line");
  if (perLine !== undefined) {
    const long = `${asset.hook}\n${asset.body}`.split("\n").map((l) => l.trim()).filter(Boolean).find((l) => l.split(/(?<![0-9])[.!?]+(?=\s+[A-Z"“])/).length > perLine);
    if (long) flags.push(`A line has more than ${perLine} sentence: "${long.slice(0, 60)}…". Put each sentence on its own line.`);
  }

  const maxTags = num("max_hashtags");
  const tags = text.match(/#\w+/g) ?? [];
  if (maxTags !== undefined && tags.length > maxTags) flags.push(`${tags.length} hashtags. The maximum is ${maxTags}.`);
  if (c.hashtags_only_at_end && tags.length > 0) {
    if (/#\w+/.test(asset.hook)) flags.push("Hashtags must go at the end, not in the first line.");
    asset.body.split("\n").forEach((line) => {
      if (/#\w+/.test(line) && line.replace(/#\w+/g, "").trim()) flags.push("Hashtags must sit on their own line at the end.");
    });
  }
  if (c.mentions_only_if_in_source) {
    for (const m of new Set(text.match(/@\w+/g) ?? [])) {
      if (!sourceNorm.includes(m.toLowerCase())) flags.push(`The mention ${m} does not appear in the source content.`);
    }
  }

  // Email
  const subjectMax = num("subject_max_words");
  if (subjectMax !== undefined && wordCount(asset.hook) > subjectMax) flags.push(`The subject line is ${wordCount(asset.hook)} words. The maximum is ${subjectMax}.`);
  if (c.subject_no_exclamation && asset.hook.includes("!")) flags.push("The subject line must not contain an exclamation mark.");
  const previewMax = num("preview_max_overlap_with_subject");
  if (previewMax !== undefined) {
    const preview = asset.body.split("\n").find((l) => /^preview:/i.test(l.trim()));
    if (!preview) flags.push('The email needs a line starting "Preview:".');
    else if (overlap(asset.hook, preview.replace(/^preview:/i, "")) > previewMax) flags.push("The preview line repeats too much of the subject line.");
  }
  const bulletsExact = num("bullets_exact");
  if (bulletsExact !== undefined) {
    const bullets = asset.body.split("\n").filter((l) => /^\s*[-•*]\s+/.test(l)).length;
    if (bullets !== bulletsExact) flags.push(`The email needs exactly ${bulletsExact} bullet points and has ${bullets}.`);
  }

  // Community
  const maxBrand = num("max_brand_mentions");
  if (maxBrand !== undefined && ctx.brand) {
    const n = text.toLowerCase().split(ctx.brand.toLowerCase()).length - 1;
    if (n > maxBrand) flags.push(`The brand name appears ${n} times. The maximum is ${maxBrand}.`);
  }
  if (c.brand_not_in_first_line && ctx.brand && asset.hook.toLowerCase().includes(ctx.brand.toLowerCase())) {
    flags.push("The brand name must not appear in the first line.");
  }

  // Short video: script rows look like "0-3s | spoken words | on-screen text"
  if (num("min_spoken_words") !== undefined) {
    const rows = `${asset.hook}\n${asset.body}`
      .split("\n")
      .filter((l) => l.includes("|") && !/^[\s|:-]+$/.test(l)) // skip markdown separator rows like |---|---|
      .map((l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((s) => s.trim()));
    if (rows.length < 3) flags.push('The script must be rows in the form "0-3s | spoken | on-screen text".');
    else {
      const spoken = rows.reduce((n, r) => n + wordCount((r[1] ?? "").replaceAll("{{brand}}", ctx.brand)), 0);
      if (spoken < num("min_spoken_words")!) flags.push(`Only ${spoken} spoken words. The minimum is ${num("min_spoken_words")}.`);
      if (spoken > num("max_spoken_words")!) flags.push(`${spoken} spoken words. The maximum is ${num("max_spoken_words")}.`);
      const beats = rows.filter((r) => {
        const m = r[0].match(/(\d+)\s*-\s*(\d+)\s*s/);
        return m && Number(m[1]) >= 15 && Number(m[2]) <= 45;
      }).length;
      if (num("max_beats") !== undefined && beats > num("max_beats")!) flags.push(`${beats} beats between 15s and 45s. The maximum is ${num("max_beats")}.`);
      if (c.hook_requires_onscreen_text && !(rows[0][2] ?? "").trim()) flags.push("The hook needs on-screen text.");
    }
  }

  // WhatsApp
  const maxEmoji = num("max_emoji");
  if (maxEmoji !== undefined) {
    const emoji = (text.match(/\p{Extended_Pictographic}/gu) ?? []).length;
    if (emoji > maxEmoji) flags.push(`${emoji} emoji. The maximum is ${maxEmoji}.`);
  }
  if (typeof c.requires_text === "string" && !text.includes(c.requires_text)) flags.push(`The message must include: "${c.requires_text}"`);

  // One proof point copied exactly from the source (written channels).
  if (["linkedin", "email", "community"].includes(channel.id)) {
    const sentences = source.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => wordCount(s) >= 6);
    const textNorm = norm(text);
    if (!sentences.some((s) => textNorm.includes(norm(s)))) flags.push("No proof point is copied exactly from the source. Include one sentence from the source word for word.");
  }

  return [...new Set(flags)];
}
