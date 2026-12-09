/**
 * F05 agenda clarity check (spec 7.3, 7.4). The model only reads; code
 * validates every answer and a person reviews before anything is published.
 */
import type { RulePack } from "@/types";
import { defaultCaller, type ModelCaller } from "@/ai/client";
import { getAiConfig } from "@/ai/config";
import { claritySystemPrompt, clarityUserPrompt } from "@/ai/prompts";
import {
  clarityResponseJsonSchema,
  clarityResponseSchema,
  type ItemVerdict as ItemAnswer,
} from "@/ai/schemas";
import {
  REASON_DISCARDED,
  REASON_FAILED,
  REASON_NOT_ANSWERED,
  REASON_NOT_CONFIGURED,
  collapseWhitespace,
  isVerbatimQuote,
  runModel,
  type ResultMeta,
} from "@/ai/validate";

export type ItemVerdict = ItemAnswer & ResultMeta;

export interface ClarityOptions {
  caller?: ModelCaller;
  /** Known item texts (e.g. from the collector). When given, every item gets
   * exactly one verdict; when absent, non-empty lines stand in for items on
   * the fallback (not-configured / failed) path. */
  items?: string[];
}

export async function classifyItems(
  agendaText: string,
  pack: RulePack,
  opts: ClarityOptions = {},
): Promise<ItemVerdict[]> {
  const caller = opts.caller ?? defaultCaller;
  const cfg = getAiConfig();
  const knownItems = (opts.items ?? agendaText.split(/\r?\n/)).map((s) => s.trim()).filter(Boolean);
  if (!agendaText.trim()) return [];

  const cantTell = (quote: string, reason: string, model: string | null): ItemVerdict => ({
    quote,
    verdict: "cant_tell",
    reason,
    confidence: "low",
    model,
    promptVersion: cfg.promptVersion,
  });

  const outcome = await runModel(
    caller,
    { system: claritySystemPrompt(pack), user: clarityUserPrompt(agendaText), schema: clarityResponseJsonSchema },
    clarityResponseSchema,
  );

  if (outcome.kind === "not_configured") return knownItems.map((q) => cantTell(q, REASON_NOT_CONFIGURED, null));
  if (outcome.kind === "failed") return knownItems.map((q) => cantTell(q, REASON_FAILED, cfg.model));

  const verdicts: ItemVerdict[] = outcome.value.items.map((a) =>
    isVerbatimQuote(a.quote, agendaText)
      ? { ...a, model: cfg.model, promptVersion: cfg.promptVersion }
      : // The unverified quote is not repeated: it is not in the record.
        cantTell("", REASON_DISCARDED, cfg.model),
  );

  if (opts.items) {
    // Every known item must come back with a verdict, even if the model skipped it.
    const covered = new Set(verdicts.filter((v) => v.quote).map((v) => collapseWhitespace(v.quote)));
    for (const item of knownItems) {
      if (!covered.has(collapseWhitespace(item))) verdicts.push(cantTell(item, REASON_NOT_ANSWERED, cfg.model));
    }
  }
  return verdicts;
}
