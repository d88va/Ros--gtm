// Fills the placeholders the AI writes. Code does this, never the AI: the AI writes {{tracking_link}} and {{brand}} only.
export const resolveText = (text: string, brand: string, url?: string) =>
  text.replaceAll("{{brand}}", brand).replaceAll("{{tracking_link}}", url ?? "{{tracking_link}}");

// A short slug from the content's title (first heading, else first line), for the UTM campaign name.
export function campaignSlug(content: string, fallback: string): string {
  const first = content.split("\n").map((l) => l.replace(/^#+\s*/, "").trim()).find(Boolean) ?? fallback;
  return (first.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)) || "campaign";
}
