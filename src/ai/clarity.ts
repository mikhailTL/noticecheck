/**
 * F05 agenda clarity check (spec 7.3, 7.4). The model only reads; code
 * validates every answer and a person reviews before anything is published.
 *
 * Quote rule (W9-4, stricter than the substring check in validate.ts): a
 * verdict counts only if its quote, whitespace collapsed, equals a whole item:
 * one of opts.items when given, otherwise a whole trimmed agenda line (list
 * marker allowed off). Anything else becomes cant_tell with the discarded reason.
 *
 * One result per item (W9-8): answers are grouped by item. Disagreeing answers,
 * or any discarded fragment of the item, make that item a single cant_tell.
 * A result's quote is the caller's item text, or for agenda lines the line
 * (whitespace collapsed, list marker removed): verbatim under the validate.ts rule.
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
  REASON_CONFLICTING,
  REASON_DISCARDED,
  REASON_FAILED,
  REASON_NOT_ANSWERED,
  REASON_NOT_CONFIGURED,
  collapseWhitespace,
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

/** Leading list marker such as "1.", "12)", "A.", "iv.", "(3)", "-", "•". */
const LIST_MARKER = /^(?:\(?(?:\d{1,3}|[A-Za-z]|[ivxlcdmIVXLCDM]{1,6})[.)]|[-*•–])\s+/;

/**
 * Whole-item forms a quote may take when no item list is given (W9-4): each
 * trimmed non-empty line of the agenda, whitespace collapsed, and the same
 * line with one leading list marker removed (so "1. Other business." accepts
 * the quote "Other business."). A fragment of a line never matches.
 */
export function agendaLines(agendaText: string): Array<{ line: string; stripped: string }> {
  const out: Array<{ line: string; stripped: string }> = [];
  for (const raw of agendaText.split(/\r?\n/)) {
    const line = collapseWhitespace(raw);
    if (!line) continue;
    out.push({ line, stripped: line.replace(LIST_MARKER, "") });
  }
  return out;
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

  // Item keys: the known items when given, otherwise the agenda's lines.
  // Each acceptable quote form maps to exactly one item key.
  const formToKey = new Map<string, string>();
  const itemKeys: string[] = [];
  /** Text reported as the result's quote: the caller's own item text. */
  const display = new Map<string, string>();
  if (opts.items) {
    for (const item of knownItems) {
      const k = collapseWhitespace(item);
      if (!formToKey.has(k)) {
        formToKey.set(k, k);
        itemKeys.push(k);
        display.set(k, item);
      }
    }
  } else {
    for (const { line, stripped } of agendaLines(agendaText)) {
      const k = stripped || line;
      if (!formToKey.has(line)) formToKey.set(line, k);
      if (stripped && !formToKey.has(stripped)) formToKey.set(stripped, k);
      if (!itemKeys.includes(k)) itemKeys.push(k);
    }
  }
  const fragmentKey = (q: string): string | undefined =>
    q ? itemKeys.find((k) => k.includes(q)) : undefined;

  // Group every answer by item (W9-8). A discarded fragment taints its item.
  const groups = new Map<string, { answers: ItemAnswer[]; discarded: boolean }>();
  const order: string[] = [];
  const group = (k: string) => {
    let g = groups.get(k);
    if (!g) {
      g = { answers: [], discarded: false };
      groups.set(k, g);
      order.push(k);
    }
    return g;
  };
  let unattributedDiscard = false;
  for (const a of outcome.value.items) {
    const q = collapseWhitespace(a.quote);
    const key = formToKey.get(q);
    if (key !== undefined) {
      group(key).answers.push(a);
      continue;
    }
    const fk = fragmentKey(q);
    if (fk !== undefined) group(fk).discarded = true;
    else unattributedDiscard = true;
  }

  const resolve = (key: string): ItemVerdict => {
    const quote = display.get(key) ?? key;
    const g = groups.get(key);
    if (!g || (g.answers.length === 0 && !g.discarded)) return cantTell(quote, REASON_NOT_ANSWERED, cfg.model);
    if (g.discarded) return cantTell(quote, REASON_DISCARDED, cfg.model);
    const first = g.answers[0]!;
    if (g.answers.some((a) => a.verdict !== first.verdict)) return cantTell(quote, REASON_CONFLICTING, cfg.model);
    return { ...first, quote, model: cfg.model, promptVersion: cfg.promptVersion };
  };

  if (opts.items) {
    // Exactly one result per known item, in the caller's order.
    return itemKeys.map(resolve);
  }
  // No item list: one result per agenda line the model answered for (headings
  // it skipped get none), plus at most one quote-less marker when an answer
  // could not be tied to any line, so a reviewer can see something was discarded.
  const verdicts = order.map(resolve);
  if (unattributedDiscard) verdicts.push(cantTell("", REASON_DISCARDED, cfg.model));
  return verdicts;
}
