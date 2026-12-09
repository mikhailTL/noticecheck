import { describe, it, expect } from "vitest";
import type { ZodTypeAny } from "zod";
import {
  clarityResponseJsonSchema,
  clarityResponseSchema,
  closedSessionResponseJsonSchema,
  closedSessionResponseSchema,
  summaryResponseJsonSchema,
  summaryResponseSchema,
} from "@/ai/schemas";

/** Minimal JSON-schema checker covering the subset we emit. */
function jsonValid(schema: any, v: unknown): boolean {
  if (schema.anyOf) return schema.anyOf.some((s: any) => jsonValid(s, v));
  if (schema.enum && !schema.enum.includes(v)) return false;
  switch (schema.type) {
    case "null": return v === null;
    case "string": return typeof v === "string";
    case "boolean": return typeof v === "boolean";
    case "array": return Array.isArray(v) && v.every((x) => jsonValid(schema.items, x));
    case "object": {
      if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
      const o = v as Record<string, unknown>;
      if (!schema.required.every((k: string) => k in o)) return false;
      if (schema.additionalProperties === false && Object.keys(o).some((k) => !(k in schema.properties))) return false;
      return Object.entries(o).every(([k, x]) => jsonValid(schema.properties[k], x));
    }
  }
  return true;
}

/** Every object: additionalProperties false and every property required. */
function strictEverywhere(schema: any): boolean {
  if (schema.anyOf) return schema.anyOf.every(strictEverywhere);
  if (schema.type === "array") return strictEverywhere(schema.items);
  if (schema.type === "object") {
    const keys = Object.keys(schema.properties).sort();
    return schema.additionalProperties === false &&
      JSON.stringify([...schema.required].sort()) === JSON.stringify(keys) &&
      Object.values(schema.properties).every(strictEverywhere);
  }
  return true;
}

const cases: Array<[string, any, ZodTypeAny, unknown, unknown]> = [
  [
    "clarity",
    clarityResponseJsonSchema,
    clarityResponseSchema,
    { items: [{ quote: "Other business.", verdict: "vague", reason: "Too vague.", confidence: "high" }] },
    { items: [{ quote: "Other business.", verdict: "violation", reason: "x", confidence: "high" }] },
  ],
  [
    "closed session",
    closedSessionResponseJsonSchema,
    closedSessionResponseSchema,
    { items: [{ quote: "Executive session.", matchedPurpose: null, citationPresent: false, verdict: "no_reason_stated", reason: "None given.", confidence: "high" }] },
    { items: [{ quote: "Executive session.", citationPresent: false, verdict: "no_reason_stated", reason: "None given.", confidence: "high" }] },
  ],
  [
    "summary",
    summaryResponseJsonSchema,
    summaryResponseSchema,
    { lang: "en", text: "The council meets.", quotedTitles: [] },
    { lang: "en", text: "The council meets.", quotedTitles: [], extra: 1 },
  ],
];

describe("zod and JSON schemas agree", () => {
  for (const [name, json, zod, valid, invalid] of cases) {
    it(`${name}: strict JSON schema`, () => expect(strictEverywhere(json)).toBe(true));
    it(`${name}: both accept the valid sample`, () => {
      expect(jsonValid(json, valid)).toBe(true);
      expect(zod.safeParse(valid).success).toBe(true);
    });
    it(`${name}: both reject the invalid sample`, () => {
      expect(jsonValid(json, invalid)).toBe(false);
      expect(zod.safeParse(invalid).success).toBe(false);
    });
  }
});
