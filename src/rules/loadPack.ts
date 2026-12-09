import type { RulePack, USState } from "@/types";
import { rulePackSchema } from "./packSchema";
import fl from "./packs/fl.json";
import ca from "./packs/ca.json";
import tx from "./packs/tx.json";
import ma from "./packs/ma.json";
import ny from "./packs/ny.json";

const RAW: Record<USState, unknown> = { FL: fl, CA: ca, TX: tx, MA: ma, NY: ny };

const cache = new Map<USState, RulePack>();

/** Loads and validates a state's rule pack. Throws if the pack JSON is malformed. */
export function loadRulePack(state: USState): RulePack {
  const hit = cache.get(state);
  if (hit) return hit;
  const raw = RAW[state];
  if (!raw) {
    throw new Error(`No rule pack for state "${state}". States covered in the pilot: FL, CA, TX, MA, NY.`);
  }
  const parsed = rulePackSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Rule pack ${state} is invalid: ${parsed.error.message}`);
  }
  if (parsed.data.state !== state) throw new Error(`Rule pack file for ${state} says state ${parsed.data.state}`);
  const pack = parsed.data as RulePack;
  cache.set(state, pack);
  return pack;
}

export function listRulePacks(): RulePack[] {
  return (Object.keys(RAW) as USState[]).map(loadRulePack);
}
