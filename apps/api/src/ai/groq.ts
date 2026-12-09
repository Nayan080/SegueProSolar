import { z } from "zod";

const endpoint = "https://api.groq.com/openai/v1/chat/completions";
const responseEnvelope = z.object({ choices: z.array(z.object({
  message: z.object({ content: z.string().max(12_000) }),
})).min(1) });

export function parseCompletion<T>(raw: unknown, schema: z.ZodType<T>) {
  const envelope = responseEnvelope.safeParse(raw);
  if (!envelope.success) return null;
  try {
    const output = schema.safeParse(JSON.parse(envelope.data.choices[0]!.message.content));
    return output.success ? output.data : null;
  } catch { return null; }
}

export function groqConfigured() { return Boolean(process.env.GROQ_API_KEY?.trim()); }

export async function complete<T>(schema: z.ZodType<T>, system: string, text: string, image?: string): Promise<{
  value: T | null; notice?: string;
}> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return { value: null };
  const fast = process.env.GROQ_FAST_MODEL?.trim() || "openai/gpt-oss-20b";
  const models = image ? [process.env.GROQ_VISION_MODEL?.trim() || "qwen/qwen3.8-27b"]
    : [...new Set([process.env.GROQ_TEXT_MODEL?.trim() || "openai/gpt-oss-120b", fast])];
  const user = image ? [{ type: "text", text }, { type: "image_url", image_url: { url: image } }] : text;

  let limited = false;
  for (const model of models) {
    try {
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(12_000),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_object" }, max_completion_tokens: 1024,
          ...(model.startsWith("openai/gpt-oss-") ? { reasoning_effort: "low" } : {}),
          ...(model === "qwen/qwen3.8-27b" ? { reasoning_effort: "none" } : {}) }),
      });
      if (response.status === 429) { limited = true; continue; }
      if (!response.ok) break;
      const value = parseCompletion(await response.json(), schema);
      if (value) return { value, ...(limited ? { notice: "Groq free-tier limit reached. The fast model handled this request." } : {}) };
      break;
    } catch { break; }
  }
  return { value: null, notice: limited
    ? "Groq free-tier rate limit reached. Try again in a few seconds or use the local results."
    : "Groq did not return a usable response. Local results are shown where available." };
}
