import { vi } from "vitest";
import type { ModelCaller, ModelRequest, ModelResponse } from "@/ai/client";

/** Fake caller that returns the queued responses in order (last one repeats). */
export function fakeCaller(...responses: Array<ModelResponse | null | Error>) {
  const calls: ModelRequest[] = [];
  let i = 0;
  const fn = vi.fn<ModelCaller>(async (req: ModelRequest) => {
    calls.push(req);
    const r = responses[Math.min(i++, responses.length - 1)];
    if (r instanceof Error) throw r;
    return r ?? null;
  });
  return { caller: fn as unknown as ModelCaller, fn, calls };
}

export const ok = (value: unknown): ModelResponse => ({ stopReason: "end_turn", text: JSON.stringify(value) });
