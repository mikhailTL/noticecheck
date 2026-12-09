/**
 * Output schemas for the AI reader (spec 7.3, 7.4). Each zod schema has a
 * matching JSON schema sent as `output_config.format`; code re-validates every
 * answer with zod because the model's output is untrusted data.
 */
import { z } from "zod";
import { checkWording } from "@/text/wording";

/**
 * Abbreviations common in legal reasons whose period does not end a sentence.
 * Matched case-insensitively as whole words. "U.S." is handled separately.
 */
const ABBREVIATIONS = ["Gov", "s", "v", "No", "St", "Stat", "Fla", "Code"];
const ABBREV_RE = new RegExp(`\\b(?:${ABBREVIATIONS.join("|")})\\.(?=\\s+\\S)`, "gi");

/**
 * At most two sentences (spec 7.3). Counts sentence-ending punctuation after
 * masking periods that do not end a sentence: decimals ("54956.9"), "U.S."
 * and the abbreviations above when more text follows them. Errs towards
 * under-counting (e.g. "...the Code. Next" counts as one), never over-counting.
 */
export function sentenceCount(s: string): number {
  const t = s
    .trim()
    .replace(/(\d)\.(?=\d)/g, "$1")
    .replace(/\bU\.S\.(?=\s+\S)/gi, "US")
    .replace(ABBREV_RE, (m) => m.slice(0, -1));
  if (!t) return 0;
  const ends = t.match(/[.!?]+(?=\s+\S|\s*$)/g);
  return Math.max(1, ends ? ends.length : 1);
}

/** Banned public wording (spec 5.2) makes the whole answer fail, so it is retried. */
const noBannedWords = (s: string) => checkWording(s).length === 0;
const BANNED_MSG = { message: "must not use banned wording (spec 5.2)" };

const reason = z
  .string()
  .min(1)
  .max(600)
  .refine((s) => sentenceCount(s) <= 2, { message: "reason must be at most two sentences" })
  .refine(noBannedWords, BANNED_MSG);
const confidence = z.enum(["high", "medium", "low"]);

// ---------- F05 agenda clarity ----------

export const itemVerdictSchema = z
  .object({
    quote: z.string().min(1),
    verdict: z.enum(["clear", "vague", "cant_tell"]),
    reason,
    confidence,
  })
  .strict();
export type ItemVerdict = z.infer<typeof itemVerdictSchema>;

export const clarityResponseSchema = z.object({ items: z.array(itemVerdictSchema) }).strict();
export type ClarityResponse = z.infer<typeof clarityResponseSchema>;

const confidenceJson = { type: "string", enum: ["high", "medium", "low"] };

export const clarityResponseJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["quote", "verdict", "reason", "confidence"],
        properties: {
          quote: { type: "string", description: "The item's exact text, copied word for word from the document." },
          verdict: { type: "string", enum: ["clear", "vague", "cant_tell"] },
          reason: { type: "string", description: "At most two sentences." },
          confidence: confidenceJson,
        },
      },
    },
  },
} as const;

// ---------- F06 closed-session purpose ----------

export const purposeAnswerSchema = z
  .object({
    quote: z.string().min(1),
    matchedPurpose: z.string().min(1).refine(noBannedWords, BANNED_MSG).nullable(),
    citationPresent: z.boolean(),
    verdict: z.enum(["matches", "no_reason_stated", "cant_tell"]),
    reason,
    confidence,
  })
  .strict();
export type PurposeAnswer = z.infer<typeof purposeAnswerSchema>;

export const closedSessionResponseSchema = z.object({ items: z.array(purposeAnswerSchema) }).strict();
export type ClosedSessionResponse = z.infer<typeof closedSessionResponseSchema>;

export const closedSessionResponseJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["quote", "matchedPurpose", "citationPresent", "verdict", "reason", "confidence"],
        properties: {
          quote: { type: "string", description: "The closed-session item's exact text, copied word for word." },
          matchedPurpose: {
            anyOf: [{ type: "string" }, { type: "null" }],
            description: "The allowed purpose the stated reason matches, or null.",
          },
          citationPresent: { type: "boolean" },
          verdict: { type: "string", enum: ["matches", "no_reason_stated", "cant_tell"] },
          reason: { type: "string", description: "At most two sentences." },
          confidence: confidenceJson,
        },
      },
    },
  },
} as const;

// ---------- F10 plain-language summary ----------

export const summaryResponseSchema = z
  .object({
    lang: z.enum(["en", "es"]),
    text: z.string().min(1).max(4000).refine(noBannedWords, BANNED_MSG),
    quotedTitles: z.array(z.string().min(1)),
  })
  .strict();
export type SummaryResponse = z.infer<typeof summaryResponseSchema>;

export const summaryResponseJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["lang", "text", "quotedTitles"],
  properties: {
    lang: { type: "string", enum: ["en", "es"] },
    text: { type: "string", description: "Short plain-language summary, about 8th-grade reading level." },
    quotedTitles: {
      type: "array",
      items: { type: "string" },
      description: "Every item title quoted in the summary, copied word for word from the document.",
    },
  },
} as const;
