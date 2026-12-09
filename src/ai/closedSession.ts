/**
 * F06 closed-session purpose check (spec 7.3, 7.4, F06 acceptance).
 * Rule enforced in code, not left to the model: an item with no stated reason
 * is ALWAYS returned as no_reason_stated / needsReview, whatever the model says
 * and even when no model is configured. Banned wording (spec 5.2) in a reason
 * fails the schema, so it is retried once, then cant_tell.
 */
import type { AgendaItem, RulePack } from "@/types";
import { defaultCaller, type ModelCaller } from "@/ai/client";
import { getAiConfig } from "@/ai/config";
import { closedSessionSystemPrompt, closedSessionUserPrompt } from "@/ai/prompts";
import {
  closedSessionResponseJsonSchema,
  closedSessionResponseSchema,
  type PurposeAnswer,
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

export type PurposeVerdict = PurposeAnswer &
  ResultMeta & {
    itemId: string;
    /** True for everything except a verified "matches"; reviewers see these first. */
    needsReview: boolean;
  };

export const REASON_NO_STATED_REASON =
  "No reason for the closed session is stated, so this item is always sent for review.";

export interface ClosedSessionOptions {
  caller?: ModelCaller;
}

function hasStatedReason(item: AgendaItem): boolean {
  return Boolean(item.statedClosedSessionReason?.trim());
}

/**
 * Processes only items with isClosedSession === true; every other item is
 * ignored (coordinator decision W9-7, option a). The collector must set the flag.
 */
export async function matchPurposes(
  items: AgendaItem[],
  pack: RulePack,
  opts: ClosedSessionOptions = {},
): Promise<PurposeVerdict[]> {
  const caller = opts.caller ?? defaultCaller;
  const cfg = getAiConfig();
  const closed = items.filter((i) => i.isClosedSession === true);
  if (closed.length === 0) return [];

  const make = (item: AgendaItem, a: Omit<PurposeAnswer, "quote">, model: string | null): PurposeVerdict => ({
    quote: item.text,
    ...a,
    itemId: item.id,
    model,
    promptVersion: cfg.promptVersion,
    needsReview: a.verdict !== "matches",
  });
  const cantTell = (item: AgendaItem, reason: string, model: string | null) =>
    make(item, { matchedPurpose: null, citationPresent: false, verdict: "cant_tell", reason, confidence: "low" }, model);
  const noReason = (item: AgendaItem, model: string | null, citationPresent = false) =>
    make(
      item,
      { matchedPurpose: null, citationPresent, verdict: "no_reason_stated", reason: REASON_NO_STATED_REASON, confidence: "high" },
      model,
    );

  const outcome = await runModel(
    caller,
    { system: closedSessionSystemPrompt(pack), user: closedSessionUserPrompt(closed), schema: closedSessionResponseJsonSchema },
    closedSessionResponseSchema,
  );

  if (outcome.kind !== "ok") {
    const model = outcome.kind === "not_configured" ? null : cfg.model;
    const reason = outcome.kind === "not_configured" ? REASON_NOT_CONFIGURED : REASON_FAILED;
    return closed.map((item) => (hasStatedReason(item) ? cantTell(item, reason, model) : noReason(item, null)));
  }

  // Index model answers by the item whose own text contains the (verified) quote.
  const answers = outcome.value.items;
  return closed.map((item) => {
    const own = answers.filter(
      (a) => isVerbatimQuote(a.quote, item.text) && collapseWhitespace(a.quote).length > 0,
    );
    const exact = own.find((a) => collapseWhitespace(a.quote) === collapseWhitespace(item.text));
    const answer = exact ?? own[0];

    if (!hasStatedReason(item)) return noReason(item, cfg.model, answer?.citationPresent ?? false);
    if (!answer) {
      const anyHallucinated = answers.some(
        (a) => !closed.some((c) => isVerbatimQuote(a.quote, c.text)),
      );
      return cantTell(item, anyHallucinated ? REASON_DISCARDED : REASON_NOT_ANSWERED, cfg.model);
    }
    const { quote: _q, ...rest } = answer;
    return make(item, rest, cfg.model);
  });
}
