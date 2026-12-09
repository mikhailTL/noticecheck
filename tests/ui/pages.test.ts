import { describe, it, expect } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RulesPage from "../../app/rules/page";
import HomePage from "../../app/page";
import BodyPage from "../../app/bodies/[id]/page";
import MeetingPage from "../../app/meetings/[id]/page";
import FlagPage from "../../app/flags/[id]/page";
import HowItWorksPage from "../../app/how-it-works/page";
import NotFound from "../../app/not-found";
import { listRulePacks } from "@/rules/loadPack";
import { getSeededRepo } from "@/data/seed";
import { PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { checksForMeeting, underReviewCheckIds } from "@/components/lookup";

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

const renderPage = (el: React.ReactElement) => visibleText(renderToStaticMarkup(el));

describe("under-review checks stay private (W12-3)", () => {
  const repo = getSeededRepo();
  const pages = {
    "MA Dec 7 meeting page": renderPage(React.createElement(MeetingPage, { params: { id: "ma-2026-12-07-regular" } })),
    "MA body page": renderPage(React.createElement(BodyPage, { params: { id: "demo-city-council" } })),
  };
  for (const [name, text] of Object.entries(pages)) {
    it(`${name} shows Under review and no result or reason for the draft-flagged check`, () => {
      expect(repo.getFlag("flag-demo-city-2026-12-07")?.status).toBe("draft");
      expect(text).toMatch(/under review/i);
      expect(text).not.toContain("first appeared online after the deadline");
      expect(text).not.toMatch(/not confirmed as the legal posting place, so this is a Note/);
      expect(text).not.toMatch(/Timing: Note/);
    });
  }
});

describe("no raw engine or pack text in public pages (W12-4)", () => {
  const repo = getSeededRepo();
  const RAW = ["legal_holiday", "hour(s)", "evaluate.ts", "spec section", "docs gaps", "in this run", "1 hours", "myfloridalegal"];
  const pages: Array<[string, React.ReactElement]> = [
    ["/", React.createElement(HomePage, {})],
    ["/?q=demo", React.createElement(HomePage, { searchParams: { q: "demo" } })],
    ["/rules", React.createElement(RulesPage)],
    ["/how-it-works", React.createElement(HowItWorksPage)],
    ["not-found", React.createElement(NotFound)],
  ];
  for (const b of repo.listBodies()) {
    pages.push([`/bodies/${b.id}`, React.createElement(BodyPage, { params: { id: b.id } })]);
    for (const m of repo.listMeetingsForBody(b.id)) {
      pages.push([`/meetings/${m.id}`, React.createElement(MeetingPage, { params: { id: m.id } })]);
    }
  }
  for (const f of repo.listPublicFlags()) {
    pages.push([`/flags/${f.id}`, React.createElement(FlagPage, { params: { id: f.id } })]);
  }

  for (const [name, el] of pages) {
    it(`${name}: no raw text or banned words`, () => {
      const text = renderPage(el);
      for (const raw of RAW) expect(text, raw).not.toContain(raw);
      for (const re of BANNED) expect(text).not.toMatch(re);
    });
  }
});

describe("body pages carry the physical-posting caveat (W12-8)", () => {
  const repo = getSeededRepo();
  for (const b of repo.listBodies()) {
    it(`/bodies/${b.id} shows the note exactly when a timing result is shown`, () => {
      const html = renderToStaticMarkup(React.createElement(BodyPage, { params: { id: b.id } }));
      const text = visibleText(html);
      const showsTiming = repo.listMeetingsForBody(b.id).some((m) => {
        const t = checksForMeeting(repo, m).byKind.timing;
        return t !== undefined && !underReviewCheckIds(repo, m).has(t.id);
      });
      // Every seeded body has at least one published timing result, so only the positive case is exercised here.
      expect(showsTiming).toBe(true);
      expect(text).toContain(PHYSICAL_POSTING_NOTE);
      expect(html.split('data-caveat="physical-posting"').length - 1).toBe(1);
    });
  }
});
