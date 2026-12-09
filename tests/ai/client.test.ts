import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const ctor = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: vi.fn() };
    constructor(opts: unknown) {
      ctor(opts);
    }
  },
}));

import { defaultCaller } from "@/ai/client";
import { classifyItems } from "@/ai/clarity";
import { summarize } from "@/ai/summary";
import { getAiConfig, AI_DEFAULTS } from "@/ai/config";
import { loadRulePack } from "@/rules/loadPack";

describe("default caller with no API key", () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  const fetchSpy = vi.fn();
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    ctor.mockClear();
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => {
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    vi.unstubAllGlobals();
  });

  it("returns null without constructing the SDK or touching the network", async () => {
    expect(await defaultCaller({ system: "s", user: "u", schema: {} })).toBeNull();
    expect(ctor).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("classifyItems marks every item cant_tell 'AI reader not configured'", async () => {
    const v = await classifyItems("1. Other business.\n2. Approve minutes of May 4.", loadRulePack("CA"));
    expect(v).toHaveLength(2);
    for (const x of v) {
      expect(x.verdict).toBe("cant_tell");
      expect(x.reason).toBe("AI reader not configured");
      expect(x.model).toBeNull();
      expect(x.promptVersion).toBe(AI_DEFAULTS.promptVersion);
    }
    expect(ctor).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("summarize returns null", async () => {
    expect(await summarize("1. Approve budget.", "es")).toBeNull();
    expect(ctor).not.toHaveBeenCalled();
  });
});

describe("config", () => {
  it("defaults per spec 7.2", () => {
    expect(getAiConfig({})).toEqual({ model: "claude-opus-5-5", effort: "low", maxTokens: 8000, promptVersion: AI_DEFAULTS.promptVersion });
  });
  it("NOTICECHECK_MODEL swaps the model without code changes", () => {
    expect(getAiConfig({ NOTICECHECK_MODEL: "claude-haiku-5-5" }).model).toBe("claude-haiku-5-5");
  });
  it("ignores an invalid effort override", () => {
    expect(getAiConfig({ NOTICECHECK_EFFORT: "turbo" }).effort).toBe("low");
  });
});
