/**
 * F10 plain-language summary (spec F10, 7.4). With no model configured the
 * summary is null (never invented). Every quoted title, and every
 * double-quoted span in the text, must appear word for word in the agenda;
 * otherwise the whole summary is discarded (null). Banned wording (spec 5.2)
 * in the text fails the schema, so it is retried once, then null.
 */
import { defaultCaller, type ModelCaller } from "@/ai/client";
import { getAiConfig } from "@/ai/config";
import { summarySystemPrompt, summaryUserPrompt } from "@/ai/prompts";
import { summaryResponseJsonSchema, summaryResponseSchema, type SummaryResponse } from "@/ai/schemas";
import { isVerbatimQuote, runModel, type ResultMeta } from "@/ai/validate";

export type Summary = SummaryResponse & ResultMeta & { model: string };

export interface SummaryOptions {
  caller?: ModelCaller;
}

/** Quoted spans in the summary text: "...", “...”, «...» and ‘...’. */
export function quotedSpans(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/"([^"]+)"|“([^”]+)”|«([^»]+)»|‘([^’]+)’/g)) {
    const s = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (s) out.push(s);
  }
  return out;
}

export async function summarize(
  agendaText: string,
  lang: "en" | "es",
  opts: SummaryOptions = {},
): Promise<Summary | null> {
  if (!agendaText.trim()) return null;
  const caller = opts.caller ?? defaultCaller;
  const cfg = getAiConfig();

  const outcome = await runModel(
    caller,
    { system: summarySystemPrompt(lang), user: summaryUserPrompt(agendaText, lang), schema: summaryResponseJsonSchema },
    summaryResponseSchema,
  );
  if (outcome.kind !== "ok") return null;

  const s = outcome.value;
  if (s.lang !== lang) return null;
  const quotes = [...s.quotedTitles, ...quotedSpans(s.text)];
  if (!quotes.every((q) => isVerbatimQuote(q, agendaText))) return null;

  return { ...s, model: cfg.model, promptVersion: cfg.promptVersion };
}
