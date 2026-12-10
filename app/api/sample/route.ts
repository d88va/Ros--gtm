import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";

// Sample inputs for the "Load sample" button. Both are fictional.
const SAMPLES: Record<string, { file: string; brand: string; audience: string; objective: string }> = {
  saas: {
    file: "saas-benchmark-report.md",
    brand: "Lumen CRM",
    audience: "Heads of Sales and founders at B2B SaaS startups in India",
    objective: "leads",
  },
  logistics: {
    file: "logistics-warehouse-article.md",
    brand: "Kestrel Freight Systems",
    audience: "Operations heads at mid-size distribution and logistics companies",
    objective: "leads",
  },
};

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "saas";
  const sample = SAMPLES[id];
  if (!sample) return NextResponse.json({ error: "Unknown sample." }, { status: 404 });
  const raw = await fs.readFile(path.join(process.cwd(), "samples", sample.file), "utf8");
  // Drop the "FICTIONAL SAMPLE" label line so it isn't treated as source content.
  const content = raw.replace(/^FICTIONAL SAMPLE\..*\n+/, "").trim();
  return NextResponse.json({ content, brand: sample.brand, audience: sample.audience, objective: sample.objective });
}
