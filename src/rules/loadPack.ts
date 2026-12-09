import type { RulePack, USState } from "@/types";
import fl from "./packs/fl.json" assert { type: "json" };
import ca from "./packs/ca.json" assert { type: "json" };
import tx from "./packs/tx.json" assert { type: "json" };
import ma from "./packs/ma.json" assert { type: "json" };
import ny from "./packs/ny.json" assert { type: "json" };

const PACKS: Record<USState, RulePack> = {
  FL: fl as unknown as RulePack,
  CA: ca as unknown as RulePack,
  TX: tx as unknown as RulePack,
  MA: ma as unknown as RulePack,
  NY: ny as unknown as RulePack,
};

export function loadRulePack(state: USState): RulePack {
  const pack = PACKS[state];
  if (!pack) {
    throw new Error(`No rule pack for state "${state}". States covered in the pilot: FL, CA, TX, MA, NY.`);
  }
  return pack;
}

export function listRulePacks(): RulePack[] {
  return Object.values(PACKS);
}
