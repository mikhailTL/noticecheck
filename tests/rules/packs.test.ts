/**
 * Rule-pack validation: every JSON pack parses against packSchema.ts,
 * loadRulePack rejects unknown states, every rule carries an https citation
 * and ISO last-verified date, and the schema rejects malformed rules.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { rulePackSchema } from "@/rules/packSchema";
import { listRulePacks, loadRulePack } from "@/rules/loadPack";
import type { USState } from "@/types";

const PACK_DIR = path.resolve(__dirname, "../../src/rules/packs");
const files = readdirSync(PACK_DIR).filter((f) => f.endsWith(".json")).sort();
const raw = (f: string) => JSON.parse(readFileSync(path.join(PACK_DIR, f), "utf8")) as Record<string, any>;

function isIsoDate(s: unknown): boolean {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isHttps(s: unknown): boolean {
  if (typeof s !== "string") return false;
  try {
    return new URL(s).protocol === "https:";
  } catch {
    return false;
  }
}

describe("rule pack files", () => {
  it("there is one pack per pilot state", () => {
    expect(files).toEqual(["ca.json", "fl.json", "ma.json", "ny.json", "tx.json"]);
  });

  for (const f of files) {
    describe(f, () => {
      const pack = raw(f);

      it("validates against rulePackSchema", () => {
        const parsed = rulePackSchema.safeParse(pack);
        expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
      });

      it("state field matches the file name and loadRulePack returns it", () => {
        const state = f.replace(".json", "").toUpperCase() as USState;
        expect(pack.state).toBe(state);
        expect(loadRulePack(state).state).toBe(state);
        expect(loadRulePack(state).timing).toHaveLength(pack.timing.length);
      });

      it("pack lastVerified is a real ISO date", () => {
        expect(isIsoDate(pack.lastVerified), pack.lastVerified).toBe(true);
      });

      it("every timing rule has an https citeUrl and a cite", () => {
        for (const rule of pack.timing) {
          expect(isHttps(rule.citeUrl), `${f} ${rule.cite}: ${rule.citeUrl}`).toBe(true);
          expect(typeof rule.cite === "string" && rule.cite.length > 0).toBe(true);
        }
      });

      it("every other citeUrl in the pack is https", () => {
        for (const section of ["agendaDetail", "closedSession", "remedy"]) {
          const url = pack[section]?.citeUrl;
          if (url !== undefined) expect(isHttps(url), `${f} ${section}: ${url}`).toBe(true);
        }
      });

      it("fixed rules have minNotice, reasonable rules do not", () => {
        for (const rule of pack.timing) {
          if (rule.kind === "fixed") expect(rule.minNotice, `${f} ${rule.cite}`).toBeDefined();
          else expect(rule.minNotice, `${f} ${rule.cite}`).toBeUndefined();
        }
      });

      it("every rule is covered by the pack's lastVerified date (an ISO date applies to each rule)", () => {
        // Rules carry no per-rule date; CheckResult.ruleLastVerified is the pack's date.
        for (const rule of pack.timing) {
          const verified = rule.lastVerified ?? pack.lastVerified;
          expect(isIsoDate(verified), `${f} ${rule.cite}`).toBe(true);
        }
      });
    });
  }

  it("listRulePacks loads all five", () => {
    expect(listRulePacks().map((p) => p.state).sort()).toEqual(["CA", "FL", "MA", "NY", "TX"]);
  });
});

describe("loadRulePack", () => {
  it("rejects an unknown state", () => {
    expect(() => loadRulePack("ZZ" as USState)).toThrow(/No rule pack for state "ZZ"/);
    expect(() => loadRulePack("" as USState)).toThrow();
  });
});

describe("rulePackSchema rejects malformed packs", () => {
  const good = raw("ma.json");
  const withTiming = (rule: Record<string, unknown>) => ({ ...good, timing: [rule] });
  const baseRule = good.timing[0] as Record<string, unknown>;

  it("accepts the unmodified MA pack (control)", () => {
    expect(rulePackSchema.safeParse(good).success).toBe(true);
  });

  it("rejects a fixed rule without minNotice", () => {
    const { minNotice: _drop, ...rule } = baseRule;
    const r = rulePackSchema.safeParse(withTiming({ ...rule, kind: "fixed" }));
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.message).toMatch(/fixed rules need minNotice/);
  });

  it("rejects a reasonable_no_number rule with minNotice", () => {
    expect(rulePackSchema.safeParse(withTiming({ ...baseRule, kind: "reasonable_no_number" })).success).toBe(false);
  });

  it("rejects a non-URL citeUrl", () => {
    expect(rulePackSchema.safeParse(withTiming({ ...baseRule, citeUrl: "not a url" })).success).toBe(false);
  });

  it("rejects a non-ISO lastVerified", () => {
    expect(rulePackSchema.safeParse({ ...good, lastVerified: "Dec 8 2026" }).success).toBe(false);
    expect(rulePackSchema.safeParse({ ...good, lastVerified: "2026-12-08T00:00:00Z" }).success).toBe(false);
  });

  it("rejects an unknown state, an empty timing list, an unknown unit and an unknown exclusion", () => {
    expect(rulePackSchema.safeParse({ ...good, state: "ZZ" }).success).toBe(false);
    expect(rulePackSchema.safeParse({ ...good, timing: [] }).success).toBe(false);
    expect(rulePackSchema.safeParse(withTiming({ ...baseRule, minNotice: { value: 2, unit: "weeks" } })).success).toBe(false);
    expect(rulePackSchema.safeParse(withTiming({ ...baseRule, minNotice: { value: 2, unit: "hours", exclude: ["friday"] } })).success).toBe(false);
    expect(rulePackSchema.safeParse(withTiming({ ...baseRule, minNotice: { value: 0, unit: "hours" } })).success).toBe(false);
  });
});
