/**
 * SYNTHETIC demo data for the public pages. Every body, meeting, notice and
 * clerk below is made up ("Demo ..."); URLs use the reserved example.org
 * domain. Check results are never hand-written: each one is produced by the
 * real rules engine (checkTiming + loadRulePack). Flag wording is generated
 * from those results.
 */
import { createHash } from "node:crypto";
import type { Repo } from "@/data/repoTypes";
import { createMemoryRepo } from "@/data/repo";
import { decide } from "@/review/queue";
import { postReply } from "@/review/replies";
import type { User } from "@/review/types";
import { checkTiming } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import { RESULT_WORDS } from "@/components/Badge";
import { formatDateTime, formatHours, STATE_NAMES } from "@/components/format";
import type { AgendaItem, Body, CheckResult, Flag, Meeting, Notice, RulePack } from "@/types";

export const DEMO_DATA_NOTE = "Demo data: every body, meeting and notice here is made up.";

/** Synthetic demo accounts. */
const REVIEWER_A: User = { id: "demo-reviewer-a", role: "reviewer" };
const REVIEWER_B: User = { id: "demo-reviewer-b", role: "reviewer" };
const DEMO_ISD_CLERK: User = { id: "demo-isd-clerk", role: "clerk", verifiedForBodyIds: ["demo-isd-board"] };

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

interface MeetingSeed {
  meeting: Meeting;
  /** One entry per notice version. */
  versions: Array<{ firstSeen: string; lastSeenAbsent: string; archived?: boolean }>;
}

const BODIES: Body[] = [
  {
    id: "demo-county-school-board",
    name: "Demo County School Board",
    state: "FL",
    type: "school_board",
    platform: "manual_fixture",
    sourceUrl: "https://example.org/demo-county-schools/meetings",
    timeZone: "America/New_York",
  },
  {
    id: "demo-city-council",
    name: "Demo City Council",
    state: "MA",
    type: "city_council",
    platform: "manual_fixture",
    sourceUrl: "https://example.org/demo-city/meetings",
    timeZone: "America/New_York",
  },
  {
    id: "demo-isd-board",
    name: "Demo ISD Board",
    state: "TX",
    type: "school_board",
    platform: "manual_fixture",
    sourceUrl: "https://example.org/demo-isd/board-meetings",
    timeZone: "America/Chicago",
  },
];

const items = (prefix: string, texts: Array<string | [string, string]>): AgendaItem[] =>
  texts.map((t, i) =>
    Array.isArray(t)
      ? { id: `${prefix}-item-${i + 1}`, text: t[0], isClosedSession: true, statedClosedSessionReason: t[1] }
      : { id: `${prefix}-item-${i + 1}`, text: t },
  );

const MEETINGS: MeetingSeed[] = [
  // Florida school board, held away from the superintendent's office: the 2-day rule applies.
  {
    meeting: {
      id: "fl-2026-12-15-regular",
      bodyId: "demo-county-school-board",
      start: "2026-12-15T18:00:00-05:00",
      meetingType: "regular",
      heldAwayFromSuperintendentOffice: true,
      sourceIds: { fixture: "fl-1" },
      items: items("fl-1", [
        "Approval of the minutes of the November 17 regular meeting",
        "Adoption of the 2027-28 instructional calendar",
        "Contract renewal for student transportation services",
        "Other business",
      ]),
    },
    versions: [{ lastSeenAbsent: "2026-12-04T09:00:00-05:00", firstSeen: "2026-12-04T10:00:00-05:00", archived: true }],
  },
  // Florida special meeting at the usual location: only "reasonable notice", so the engine can only say Note.
  {
    meeting: {
      id: "fl-2026-12-11-special",
      bodyId: "demo-county-school-board",
      start: "2026-12-11T17:30:00-05:00",
      meetingType: "special",
      sourceIds: { fixture: "fl-2" },
      items: items("fl-2", ["Workshop on the facilities master plan"]),
    },
    versions: [{ lastSeenAbsent: "2026-12-08T14:00:00-05:00", firstSeen: "2026-12-08T15:00:00-05:00" }],
  },
  // Massachusetts: the spec 5.3 pattern. Monday 7 PM meeting first seen Friday 2-3 PM.
  {
    meeting: {
      id: "ma-2026-12-07-regular",
      bodyId: "demo-city-council",
      start: "2026-12-07T19:00:00-05:00",
      meetingType: "regular",
      sourceIds: { fixture: "ma-1" },
      items: items("ma-1", [
        "Public hearing on the proposed zoning amendment for the Main Street district",
        "Discussion",
        ["Executive session", "To discuss strategy with respect to collective bargaining"],
      ]),
    },
    versions: [{ lastSeenAbsent: "2026-12-04T14:00:00-05:00", firstSeen: "2026-12-04T15:00:00-05:00" }],
  },
  {
    meeting: {
      id: "ma-2026-12-14-regular",
      bodyId: "demo-city-council",
      start: "2026-12-14T19:00:00-05:00",
      meetingType: "regular",
      sourceIds: { fixture: "ma-2" },
      items: items("ma-2", ["FY2028 budget overview from the city manager", "Appointment to the library board of trustees"]),
    },
    versions: [{ lastSeenAbsent: "2026-12-08T09:00:00-05:00", firstSeen: "2026-12-08T10:00:00-05:00", archived: true }],
  },
  // Texas: Tuesday 6 PM meeting first seen Monday morning. Late under both readings of "business days".
  {
    meeting: {
      id: "tx-2026-12-01-regular",
      bodyId: "demo-isd-board",
      start: "2026-12-01T18:00:00-06:00",
      meetingType: "regular",
      sourceIds: { fixture: "tx-1" },
      items: items("tx-1", [
        "Consider and take action on the district improvement plan",
        "Consider and take action on a construction change order for the new elementary campus",
        ["Closed meeting", "Tex. Gov't Code 551.074, personnel matters"],
      ]),
    },
    versions: [
      { lastSeenAbsent: "2026-11-30T09:00:00-06:00", firstSeen: "2026-11-30T10:00:00-06:00", archived: true },
      { lastSeenAbsent: "2026-11-30T15:00:00-06:00", firstSeen: "2026-11-30T16:00:00-06:00" },
    ],
  },
  // Texas: Monday meeting first seen the Wednesday before. The two readings disagree, so Can't tell.
  {
    meeting: {
      id: "tx-2026-12-14-regular",
      bodyId: "demo-isd-board",
      start: "2026-12-14T18:00:00-06:00",
      meetingType: "regular",
      sourceIds: { fixture: "tx-2" },
      items: items("tx-2", ["Consider and take action on the 2027-28 school calendar", "Other business"]),
    },
    versions: [{ lastSeenAbsent: "2026-12-09T09:00:00-06:00", firstSeen: "2026-12-09T10:00:00-06:00" }],
  },
  // Texas: posted well ahead.
  {
    meeting: {
      id: "tx-2026-12-17-special",
      bodyId: "demo-isd-board",
      start: "2026-12-17T18:30:00-06:00",
      meetingType: "special",
      sourceIds: { fixture: "tx-3" },
      items: items("tx-3", ["Canvass of the bond election results"]),
    },
    versions: [{ lastSeenAbsent: "2026-12-07T09:00:00-06:00", firstSeen: "2026-12-07T10:00:00-06:00" }],
  },
];

function listWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function minNoticeWords(pack: RulePack, cite: string): string {
  const rule = pack.timing.find((r) => r.cite === cite);
  const mn = rule?.minNotice;
  if (!mn) return "reasonable notice, with no fixed number";
  const unit = mn.unit === "hours" ? "hours" : mn.unit === "business_days" ? "business days" : "calendar days";
  const exclude = mn.exclude?.length
    ? `, not counting ${listWords(mn.exclude.map((e) => (e === "legal_holiday" ? "legal holidays" : `${e[0]!.toUpperCase()}${e.slice(1)}s`)))}`
    : "";
  return `notice at least ${mn.value} ${unit} before the meeting${exclude}`;
}

/** Builds the public flag wording (spec 5.3 pattern) from a real check result. Describes the notice, never a person. */
export function flagTextFor(check: CheckResult, body: Body, meeting: Meeting, notice: Notice, pack: RulePack): string {
  const d = check.details as { noticeHours?: { atMost?: number | null }; physicalPostingNote?: string; reason?: string };
  const tz = body.timeZone;
  const atMost = d.noticeHours?.atMost;
  const parts = [
    `${RESULT_WORDS[check.result]}: this agenda for the ${formatDateTime(meeting.start, tz)} meeting was first seen online between ${formatDateTime(notice.lastSeenAbsent, tz)} and ${formatDateTime(notice.firstSeen, tz)}.`,
    atMost !== null && atMost !== undefined ? `That is at most ${formatHours(atMost)} of notice, counting every hour.` : "",
    `${STATE_NAMES[body.state] ?? body.state} requires ${minNoticeWords(pack, check.ruleCite)} (${check.ruleCite}).`,
    d.reason ?? "",
    d.physicalPostingNote ?? "",
  ];
  return parts.filter(Boolean).join(" ");
}

function build(): Repo {
  // Demo clock: review and reply timestamps come from the repo's audit clock,
  // so it is pinned to fixed demo dates while seeding, then released to real time.
  let clock: string | undefined;
  const repo = createMemoryRepo({ now: () => clock ?? new Date().toISOString() });
  for (const b of BODIES) repo.upsertBody(b);

  const checksByMeeting = new Map<string, CheckResult>();

  for (const { meeting, versions } of MEETINGS) {
    repo.upsertMeeting(meeting);
    const body = BODIES.find((b) => b.id === meeting.bodyId)!;
    const pack = loadRulePack(body.state);
    let latest: Notice | undefined;
    versions.forEach((v, i) => {
      const version = i + 1;
      const rawText = [
        `DEMO DATA. ${body.name} -- ${meeting.meetingType} meeting, ${meeting.start}. Agenda version ${version}.`,
        ...(meeting.items ?? []).map((it, j) => `${j + 1}. ${it.text}`),
      ].join("\n");
      const id = `${meeting.id}-v${version}`;
      latest = repo.addNotice({
        id,
        meetingId: meeting.id,
        version,
        url: `${body.sourceUrl}/${meeting.id}/agenda-v${version}`,
        sha256: sha256(rawText),
        firstSeen: v.firstSeen,
        lastSeenAbsent: v.lastSeenAbsent,
        ...(v.archived
          ? { archiveUrl: `https://archive.example.org/demo/${id}`, archiveTime: new Date(new Date(v.firstSeen).getTime() + 5 * 60_000).toISOString() }
          : {}),
        rawText,
      });
      // Timing is judged on when the FIRST version appeared; later versions are kept as snapshots.
      if (version === 1) {
        const check = repo.addCheck(checkTiming(latest, meeting, pack, body.timeZone, { bodyType: body.type }));
        checksByMeeting.set(meeting.id, check);
      }
    });
  }

  const flagFor = (meetingId: string, id: string, createdAt: string): Flag | undefined => {
    const check = checksByMeeting.get(meetingId);
    const meeting = repo.getMeeting(meetingId);
    if (!check || !meeting) return undefined;
    // Only results worth a person's review become flags.
    if (check.result !== "possible_issue" && check.result !== "note") return undefined;
    const body = repo.getBody(meeting.bodyId)!;
    const notice = repo.getNotice(check.noticeId)!;
    // Flags always start as drafts; only the review queue (decide) can publish them.
    return repo.addFlag({
      id,
      checkId: check.id,
      status: "draft",
      publicText: flagTextFor(check, body, meeting, notice, loadRulePack(body.state)),
      createdAt,
    });
  };

  // Approved flag: Texas late posting. Published through the real review queue:
  // two different reviewer accounts approve, then the verified clerk replies.
  const approved = flagFor("tx-2026-12-01-regular", "flag-demo-isd-2026-12-01", "2026-11-30T17:00:00Z");
  if (approved) {
    clock = "2026-12-02T15:00:00.000Z";
    decide(repo, approved.id, REVIEWER_A, { kind: "approve" });
    clock = "2026-12-03T16:30:00.000Z";
    decide(repo, approved.id, REVIEWER_B, { kind: "approve" });
    clock = "2026-12-04T14:00:00.000Z";
    postReply(
      repo,
      approved.id,
      DEMO_ISD_CLERK,
      "The agenda was also posted on the bulletin board at the district administration building. We are reviewing why the website copy went up late.",
    );
  }

  // Draft flag: one approval so far, waiting for a second review. Never shown on public pages.
  const draft = flagFor("ma-2026-12-07-regular", "flag-demo-city-2026-12-07", "2026-12-04T21:00:00Z");
  if (draft) {
    clock = "2026-12-05T15:00:00.000Z";
    decide(repo, draft.id, REVIEWER_A, { kind: "approve" });
  }
  clock = undefined;

  return repo;
}

let singleton: Repo | undefined;

/** The seeded demo repository (one per server process). */
export function getSeededRepo(): Repo {
  if (!singleton) singleton = build();
  return singleton;
}
