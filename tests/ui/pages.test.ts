import { describe, it, expect } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RulesPage from "../../app/rules/page";
import { listRulePacks } from "@/rules/loadPack";
import { getSeededRepo } from "@/data/seed";

const BANNED = [/\bviolations?\b/i, /\billegal/i, /broke the law/i];
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
const visibleText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("/rules page (F16)", () => {
  const html = renderToStaticMarkup(React.createElement(RulesPage));
  const text = visibleText(html);

  it("contains no banned words", () => {
    for (const re of BANNED) expect(text).not.toMatch(re);
  });

  it("shows every rule's citation link, the remedy description and last-verified date", () => {
    for (const p of listRulePacks()) {
      for (const r of p.timing) expect(html).toContain(`href="${attr(r.citeUrl)}"`);
      if (p.remedy.citeUrl) expect(html).toContain(`href="${attr(p.remedy.citeUrl)}"`);
      expect(text).toContain(p.remedy.description.replace(/\s+/g, " "));
    }
    expect(text).toContain("December 8, 2026");
  });
});

describe("seeded demo repo", () => {
  const repo = getSeededRepo();

  it("publishes the approved flag only through two different reviewers, with a clerk reply", () => {
    const flag = repo.getFlag("flag-demo-isd-2026-12-01");
    expect(flag?.status).toBe("approved");
    const approvers = new Set(repo.listReviewsForFlag(flag!.id).filter((r) => r.decision === "approve").map((r) => r.reviewer));
    expect(approvers.size).toBe(2);
    expect(repo.listRepliesForFlag(flag!.id)).toHaveLength(1);
    expect(repo.listAudit().some((a) => a.who === "demo-reviewer-a")).toBe(true);
  });

  it("keeps the draft flag off the public list", () => {
    expect(repo.getFlag("flag-demo-city-2026-12-07")?.status).toBe("draft");
    expect(repo.listPublicFlags().map((f) => f.id)).not.toContain("flag-demo-city-2026-12-07");
  });
});
