import { describe, it, expect, vi, afterEach } from "vitest";

const create = vi.fn();
const ctor = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create };
    constructor(opts: unknown) {
      ctor(opts);
    }
  },
}));

import { defaultCaller } from "@/ai/client";

describe("default caller request shape (SDK mocked, no network)", () => {
  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });
  it("sends adaptive thinking + output_config, no tools, maxRetries 0, and reads text blocks only", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key-not-real";
    create.mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [
        { type: "thinking", thinking: "..." },
        { type: "text", text: '{"items":[]}' },
      ],
    });
    const schema = { type: "object" };
    const res = await defaultCaller({ system: "SYS", user: "USER", schema });
    expect(res).toEqual({ stopReason: "end_turn", text: '{"items":[]}' });
    expect(ctor).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0 }));
    const body = create.mock.calls[0]![0];
    expect(body).toMatchObject({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      system: "SYS",
      messages: [{ role: "user", content: "USER" }],
      thinking: { type: "adaptive" },
      output_config: { effort: "low", format: { type: "json_schema", schema } },
    });
    expect(body).not.toHaveProperty("tools");
  });
});
