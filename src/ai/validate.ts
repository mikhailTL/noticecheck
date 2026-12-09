/**
 * Shared runner and checks for every AI answer (spec 7.4):
 * - null caller (no API key)       -> not_configured (callers mark Can't tell)
 * - stop at max_tokens / refusal,
 *   unparseable JSON, schema fail,
 *   or a thrown error              -> retry once, then failed (Can't tell)
 * - quotes must appear verbatim in the snapshot text (checked per answer by
 *   the callers with isVerbatimQuote)
 * Model output is only ever parsed as JSON and returned as plain strings:
 * never executed, never interpolated into queries or HTML (LLM05).
 */
import type { ZodType } from "zod";
import type { ModelCaller, ModelRequest } from "@/ai/client";

export const REASON_NOT_CONFIGURED = "AI reader not configured";
export const REASON_FAILED = "The AI answer failed its checks twice, so this is marked Can't tell.";
export const REASON_DISCARDED =
  "The AI answer was discarded because its quote was not found word for word in the agenda.";
export const REASON_CONFLICTING = "The AI reader gave conflicting answers for this item, so it is marked Can't tell.";
export const REASON_NOT_ANSWERED = "The AI reader gave no usable answer for this item.";

export const MAX_ATTEMPTS = 2; // first try + one retry

const FAIL_STOP_REASONS = new Set(["max_tokens", "refusal"]);

export type RunOutcome<T> =
  | { kind: "ok"; value: T; attempts: number }
  | { kind: "not_configured" }
  | { kind: "failed"; attempts: number; lastError: string };

export async function runModel<T>(
  caller: ModelCaller,
  req: ModelRequest,
  schema: ZodType<T>,
): Promise<RunOutcome<T>> {
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let res;
    try {
      res = await caller(req);
    } catch (e) {
      lastError = `caller error: ${e instanceof Error ? e.message : String(e)}`;
      continue;
    }
    if (res === null) return { kind: "not_configured" };
    if (FAIL_STOP_REASONS.has(res.stopReason)) {
      lastError = `stop_reason ${res.stopReason}`;
      continue;
    }
    let json: unknown;
    try {
      json = JSON.parse(res.text);
    } catch {
      lastError = "unparseable JSON";
      continue;
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      lastError = `schema: ${parsed.error.issues.map((i) => i.message).join("; ")}`;
      continue;
    }
    return { kind: "ok", value: parsed.data, attempts: attempt };
  }
  return { kind: "failed", attempts: MAX_ATTEMPTS, lastError };
}

/**
 * Quote-matching rule (the only normalization allowed): collapse every run of
 * whitespace (spaces, tabs, newlines) to a single space and trim, on both the
 * quote and the snapshot; then the quote must be an exact, case-sensitive
 * substring. No punctuation, case or Unicode folding. A quote that fails makes
 * that answer Can't tell; it is never silently dropped.
 */
export function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function isVerbatimQuote(quote: string, snapshot: string): boolean {
  const q = collapseWhitespace(quote);
  return q.length > 0 && collapseWhitespace(snapshot).includes(q);
}

/** Provenance carried on every result so it maps onto CheckResult. */
export interface ResultMeta {
  /** Model that produced the answer; null when no model was called. */
  model: string | null;
  promptVersion: string;
}
