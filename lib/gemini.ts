// One helper for every AI call. Uses Gemini if GEMINI_API_KEY is set, otherwise OpenAI if OPENAI_API_KEY is set.
// Errors are thrown as plain messages. No fake fallback text, ever.
import { GoogleGenAI } from "@google/genai";

async function callGemini(key: string, system: string, prompt: string): Promise<string | undefined> {
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey: key });
  try {
    const res = await ai.models.generateContent({
      model,
      contents: prompt,
      config: { systemInstruction: system, responseMimeType: "application/json", temperature: 0.6 },
    });
    return res.text;
  } catch (e) {
    throw new Error(`The Gemini call failed (model ${model}): ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function callOpenAI(key: string, system: string, prompt: string): Promise<string | undefined> {
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.6,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
    });
  } catch (e) {
    throw new Error(`The OpenAI call failed (model ${model}): ${e instanceof Error ? e.message : String(e)}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`The OpenAI call failed (model ${model}): ${data?.error?.message || res.statusText}`);
  }
  return data?.choices?.[0]?.message?.content;
}

export async function generateJson<T>(system: string, prompt: string): Promise<T> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openaiKey) {
    throw new Error("No AI key found. Add GEMINI_API_KEY or OPENAI_API_KEY to .env.local and restart npm run dev.");
  }

  const text = geminiKey ? await callGemini(geminiKey, system, prompt) : await callOpenAI(openaiKey!, system, prompt);
  if (!text) throw new Error("The AI returned an empty answer.");

  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error("The AI did not return valid JSON. Try again.");
  }
}
