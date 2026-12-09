/**
 * AI reader configuration (spec 7.2). The model ID and effort live in this one
 * place so the model can be swapped without code changes:
 *   NOTICECHECK_MODEL   overrides the model ID (e.g. a cheaper model that has
 *                       passed the same evaluation set, spec 7.4)
 *   NOTICECHECK_EFFORT  overrides the effort level
 * Read at call time (not import time) so a deploy-time env change applies.
 */

export type Effort = "low" | "medium" | "high" | "max";

export interface AiConfig {
  model: string;
  effort: Effort;
  maxTokens: number;
  /** Bump whenever a prompt or schema changes; stored on every CheckResult. */
  promptVersion: string;
}

export const AI_DEFAULTS: AiConfig = {
  model: "claude-opus-5-5",
  effort: "low",
  maxTokens: 8000,
  promptVersion: "2026-12-09.1",
};

const EFFORTS: readonly Effort[] = ["low", "medium", "high", "max"];

export function getAiConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const model = env.NOTICECHECK_MODEL?.trim() || AI_DEFAULTS.model;
  const effortEnv = env.NOTICECHECK_EFFORT?.trim() as Effort | undefined;
  const effort = effortEnv && EFFORTS.includes(effortEnv) ? effortEnv : AI_DEFAULTS.effort;
  return { ...AI_DEFAULTS, model, effort };
}
