import { describe, it, expect } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EvidenceCard, EVIDENCE_FIELDS, findMissingEvidenceFields } from "@/components/EvidenceCard";
import { Badge, RESULT_WORDS } from "@/components/Badge";
import { checkTiming } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { CheckResultWord, Meeting, Notice } from "@/types";

const BANNED = [/violation/i, /illegal/i, /broke the law/i];

const notice: Notice = {
  id: "n-test-1",
  meetingId: "m-test-1",
  version: 1,
  url: "https://example.org/demo/agenda",
  sha256: "a".repeat(64),
  firstSeen: "2026-03-13T15:00:00-04:00",
  lastSeenAbsent: "2026-03-13T14:00:00-04:00",
  rawText: "Demo agenda",
};
const meeting: Meeting = {
  id: "m-test-1",
  bodyId: "b-test",
  start: "2026-03-16T19:00:00-04:00",
  meetingType: "regular",
  sourceIds: {},
};
// Real engine result (spec 6.3 MA example), never hand-written.
const check = checkTiming(notice, meeting, loadRulePack("MA"), "America/New_York");

function render(props: Partial<React.ComponentProps<typeof EvidenceCard>> = {}): string {
  return renderToStaticMarkup(
    React.createElement(EvidenceCard, {
      check,
      notice,
      snapshots: [notice],
      timeZone: "America/New_York",
      ...props,
    }),
  );
}

describe("EvidenceCard (F08)", () => {
  it("renders all eight evidence fields", () => {
    const html = render();
    expect(EVIDENCE_FIELDS).toHaveLength(8);
    for (const f of EVIDENCE_FIELDS) expect(html).toContain(`data-field="${f}"`);
    expect(findMissingEvidenceFields(html)).toEqual([]);
  });

  it("shows the citation link, hash, last-verified date and fallbacks", () => {
    const html = render();
    expect(html).toContain(check.ruleCiteUrl);
    expect(html).toContain("Mass. Gen. Laws c. 30A, s. 20(b)");
    expect(html).toContain("a".repeat(64));
    expect(html).toContain("December 8, 2026");
    expect(html).toMatch(/Not archived/);
    expect(html).toMatch(/No AI note/);
  });

  it("shows the archive link and AI note when present", () => {
    const html = render({
      notice: { ...notice, archiveUrl: "https://archive.example.org/n-test-1", archiveTime: "2026-03-13T15:05:00-04:00" },
      aiNote: "The item text is a quote from the agenda.",
    });
    expect(html).toContain("https://archive.example.org/n-test-1");
    expect(html).toContain("The item text is a quote from the agenda.");
    expect(html).not.toMatch(/Not archived/);
  });

  it("carries the physical-posting caveat and Not legal advice", () => {
    const html = render();
    expect(html).toMatch(/physical bulletin board/);
    expect(html).toMatch(/Not legal advice/);
  });

  it("a card missing any field fails the check", () => {
    const html = render();
    for (const f of EVIDENCE_FIELDS) {
      const broken = html.replace(`data-field="${f}"`, "");
      expect(findMissingEvidenceFields(broken)).toEqual([f]);
    }
  });

  it("never uses banned words", () => {
    const html = render({ aiNote: "Some note." });
    for (const re of BANNED) expect(html).not.toMatch(re);
  });
});

describe("Badge (spec 5.2)", () => {
  const all: CheckResultWord[] = ["meets_the_rule", "note", "possible_issue", "cant_tell"];
  it("every result has its word and a non-color shape", () => {
    const shapes = new Set<string>();
    for (const r of all) {
      const html = renderToStaticMarkup(React.createElement(Badge, { result: r, label: "Timing" }));
      expect(html).toContain(RESULT_WORDS[r].replace("'", "&#x27;"));
      const shape = html.match(/data-shape="([a-z]+)"/)?.[1];
      expect(shape).toBeTruthy();
      shapes.add(shape!);
      for (const re of BANNED) expect(html).not.toMatch(re);
    }
    expect(shapes.size).toBe(4);
  });
});
