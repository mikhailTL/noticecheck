/**
 * Banned public wording (spec 5.2, 8.1 principle 3): "possible issue", never
 * "violation", and never a claim that anyone broke the law. Shared by the AI
 * reader (src/ai) and the review queue.
 *
 * Normaliser copied from src/review/queue.ts: NFKC (folds full-width and other
 * compatibility forms), every run of whitespace -- including newlines, tabs,
 * NBSP and other Unicode spaces -- to one space, then lowercase. So
 * "broke\u00a0 the\nlaw" matches "broke the law".
 *
 * Only checks banned words; an empty string returns [] (callers that require
 * non-empty text must check that themselves).
 */

const BANNED: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "violation", pattern: /\bviolations?\b/ },
  { label: "illegal", pattern: /\billegal(?:ly|ity)?\b/ },
  { label: "broke the law", pattern: /\bbroke the law\b/ },
];

export function normaliseForWordingCheck(text: string): string {
  return text.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
}

/** Returns one message per banned phrase found. Empty array = OK. */
export function checkWording(text: string): string[] {
  const normalised = normaliseForWordingCheck(text ?? "");
  if (!normalised) return [];
  return BANNED.filter((b) => b.pattern.test(normalised)).map(
    (b) => `Text must not use the words "${b.label}" (spec 5.2).`,
  );
}
