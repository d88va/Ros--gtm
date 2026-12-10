// Shows text with the words a check complained about highlighted, so you can see what to fix.
// Terms are pulled out of the Cut's plain-English flags (the quoted number, phrase or ALL CAPS word).
export function flagTerms(flags: string[]): string[] {
  const patterns = [
    /^The number "(.+)" does not appear/,
    /^The quoted text "(.+)" does not appear/,
    /^Banned phrase: "(.+)"\./,
    /the word "(.+)" is in ALL CAPS/,
    /^The mention (\S+) does not appear/,
  ];
  const terms = flags.flatMap((f) => patterns.map((p) => f.match(p)?.[1]).filter((t): t is string => !!t));
  return Array.from(new Set(terms));
}

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export default function Marked({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  const re = new RegExp(`(?<![\\w])(${[...terms].sort((a, b) => b.length - a.length).map(escape).join("|")})(?![\\w])`, "gi");
  const parts = text.split(re); // odd positions are the matches
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <mark key={i} title="Flagged by a check">{part}</mark> : part))}
    </>
  );
}
