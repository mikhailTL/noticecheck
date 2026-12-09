/**
 * The only place NoticeCheck talks to a model. SERVER-ONLY: it reads
 * ANTHROPIC_API_KEY and must never be bundled into client components.
 *
 * Responsible-AI constraints (spec 7.1, 8.2):
 * - No tools are ever passed (LLM06 excessive agency).
 * - With no API key the caller returns null; callers turn that into
 *   "Can't tell" and never invent a verdict.
 */
import type { MessageCreateParamsNonStreaming, TextBlock } from "@anthropic-ai/sdk/resources/messages";
import { getAiConfig } from "@/ai/config";

export interface ModelRequest {
  system: string;
  user: string;
  /** JSON schema for structured output (output_config.format). */
  schema: object;
}

export interface ModelResponse {
  stopReason: string;
  text: string;
}

export type ModelCaller = (req: ModelRequest) => Promise<ModelResponse | null>;

export const defaultCaller: ModelCaller = async ({ system, user, schema }) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  if (typeof window !== "undefined") {
    throw new Error("src/ai/client.ts is server-only");
  }

  // Imported lazily so that, with no key, the SDK is never even loaded.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  // maxRetries: 0 -- the spec's retry-once rule (validate.ts) is the only
  // retry; SDK retries would stack on top of it. Thrown errors propagate and
  // runModel counts them as a failed attempt.
  const cfg = getAiConfig();

  const body: {
    model: string;
    max_tokens: number;
    system: string;
    messages: Array<{ role: "user"; content: string }>;
    thinking: { type: "adaptive" };
    output_config: { effort: string; format: { type: "json_schema"; schema: object } };
  } = {
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    system,
    messages: [{ role: "user", content: user }],
    thinking: { type: "adaptive" },
    output_config: {
      effort: cfg.effort,
      format: { type: "json_schema", schema },
    },
    // Deliberately no `tools`: the reader never calls tools.
  };

  // The installed SDK (0.32.1) predates adaptive thinking, `output_config`
  // (effort + structured outputs) and the "refusal" stop reason, so its types
  // reject this body. The SDK serializes the body as-is, so this is the one
  // narrow cast past the stale types, rather than upgrade the pinned dependency (spec 14.6).
  const res = await client.messages.create(body as unknown as MessageCreateParamsNonStreaming);

  // Adaptive thinking may put a thinking block first: take text blocks only.
  const text = res.content
    .filter((b): b is TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  // stop_reason compared as a plain string downstream ("refusal" is not in
  // 0.32.1's union type).
  return { stopReason: String(res.stop_reason ?? "unknown"), text };
};
