/**
 * One collector poll for one body, end to end (spec M3, F02, F03, F04, 9.1).
 *
 *   Legistar events -> capture published agendas -> watcher (first seen / changed)
 *   -> for each new notice version: upsert Meeting, request an archive capture,
 *      add the Notice, run the timing check, store it, and create a DRAFT flag
 *      when a person should look at it.
 *
 * A draft flag is created when the result is possible_issue, or when it is a
 * note that was downgraded from possible_issue (website not confirmed as the
 * legal posting place), so a reviewer still sees it. Flags are never created
 * approved here: only the review queue (F09) can make a flag public.
 *
 * Archive calls (default) go through requestCapture(url) with NO opts.fetch: they never use the
 * polite fetch, by orchestrator ruling.
 *
 * Contact (spec 9.4): when no fetch is injected, runPoll builds a polite fetch that needs a
 * contact address, from input.userAgent or NOTICECHECK_CONTACT. With neither, createPoliteFetch
 * throws MissingContactError and runPoll rejects before any request is made (fail fast, by design).
 *
 * Failure handling:
 *  - An agenda that cannot be fetched is passed to the watcher as
 *    { snapshot: null, fetchError } with agendaUrl still set, which the watcher
 *    treats as "unknown", never as "absent". Reported in errors and audit-logged.
 *  - Watcher events are persisted in order. An event whose version is not the
 *    next one the repo expects (replayed or stale watch state) is skipped with
 *    an audit entry instead of crashing the poll.
 *  - Archive failures (F03) never stop the poll: the notice is stored without
 *    archiveUrl, and the failure is reported and audit-logged.
 */
import type { ArchiveResult, FetchLike, MeetingRecord, Snapshot } from "@/collector/types";
import type { Repo } from "@/data/repoTypes";
import type { Body, CheckResult, Flag, Meeting, Notice } from "@/types";
import { fetchEvents } from "@/collector/adapters/legistar";
import { capture } from "@/collector/snapshot";
import { requestCapture } from "@/collector/archive";
import { createPoliteFetch } from "@/collector/http";
import { observePoll, toNotice, type PollEntry, type WatchState } from "@/collector/watcher";
import { candidateRules, checkTiming } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import { buildFlagText } from "./flagText";

export interface RunPollInput {
  repo: Repo;
  body: Body;
  /** ISO instant of this poll; also the "first seen" time of anything new. */
  pollAt: string;
  /** Injected fetch (tests pass a fixture fake). Defaults to the polite fetch from collector/http. */
  fetch?: FetchLike;
  watchState: WatchState;
  /** Archive capture (F03). Defaults to Save Page Now via requestCapture. Must not throw, but is guarded anyway. */
  archive?: (url: string) => Promise<ArchiveResult>;
  /** Earliest meeting date to fetch. Defaults to pollAt. */
  since?: Date;
  /** User-Agent for the default polite fetch (e.g. "NoticeCheck/0.1 (+contact: ...)"). Ignored when fetch is injected. */
  userAgent?: string;
  /** Legistar token for clients that need one. */
  token?: string;
}

export interface RunPollResult {
  watchState: WatchState;
  newNotices: Notice[];
  checks: CheckResult[];
  draftFlags: Flag[];
  /** Agenda captures that failed this poll (those meetings were skipped, not marked absent). */
  errors: string[];
  /** Notices stored without an archive link, with the reason. */
  archiveFailures: Array<{ noticeId: string; url: string; reason: string }>;
}

/** Whether a timing check should become a draft flag for human review. */
export function needsReview(check: CheckResult): boolean {
  if (check.result === "possible_issue") return true;
  return check.result === "note" && (check.details as { downgradedFrom?: unknown }).downgradedFrom === "possible_issue";
}

export async function runPoll(input: RunPollInput): Promise<RunPollResult> {
  const { repo, body, pollAt, watchState } = input;
  // ONE polite fetch per run, shared by the Legistar API and agenda capture, so per-host
  // spacing, robots.txt and the conditional-request cache apply across both.
  const fetch: FetchLike = input.fetch ?? createPoliteFetch(input.userAgent ? { userAgent: input.userAgent } : {});
  if (body.platform !== "legistar" || !body.legistarClient) {
    throw new Error(`runPoll: body ${body.id} is not a Legistar body with a legistarClient`);
  }
  // Orchestrator ruling: archive calls do NOT use the polite fetch (web.archive.org robots.txt
  // could silently block every Save Page Now POST, and POSTs must not be retried). requestCapture
  // uses global fetch with its own User-Agent.
  const archive = input.archive ?? ((url: string) => requestCapture(url));
  const pack = loadRulePack(body.state);
  const since = input.since ?? new Date(pollAt);

  const records = await fetchEvents(body.legistarClient, since, { tz: body.timeZone, fetch, token: input.token });

  const errors: string[] = [];
  // fetchError + snapshot null + agendaUrl set = the watcher's "download failed / unknown" marker.
  const entries: PollEntry[] = [];
  const snapshots = new Map<string, Snapshot>();
  for (const record of records) {
    if (!record.agendaUrl) {
      entries.push({ record, snapshot: null });
      continue;
    }
    try {
      const snapshot = await capture(record.agendaUrl, { fetch, now: () => new Date(pollAt) });
      snapshots.set(record.sourceId, snapshot);
      entries.push({ record, snapshot });
    } catch (err) {
      const fetchError = err instanceof Error ? err.message : String(err);
      errors.push(`agenda capture failed for event ${record.sourceId}: ${fetchError}`);
      entries.push({ record, snapshot: null, fetchError });
    }
  }

  const observed = observePoll(watchState, pollAt, entries);
  for (const f of observed.fetchFailures) {
    repo.audit({ who: "collector", what: `agenda fetch failed body=${body.id} event=${f.sourceId} (poll treated as unknown): ${f.error}`, when: f.pollAt });
  }
  const byId = new Map<string, MeetingRecord>(records.map((r) => [r.sourceId, r]));

  const newNotices: Notice[] = [];
  const checks: CheckResult[] = [];
  const draftFlags: Flag[] = [];
  const archiveFailures: RunPollResult["archiveFailures"] = [];

  for (const event of observed.events) {
    // Only posting events create notices (fetch failures come back in observed.fetchFailures and are audit-logged above).
    if (event.type !== "notice_first_seen" && event.type !== "notice_changed") continue;
    const record = byId.get(event.sourceId);
    if (!record) continue; // cannot happen: events come only from this poll's records

    const meetingId = `${body.id}:${record.sourceId}`;
    const expectedVersion = (repo.latestNotice(meetingId)?.version ?? 0) + 1;
    if (event.version !== expectedVersion) {
      repo.audit({
        who: "collector",
        what: `skipped notice event meeting=${meetingId} version=${event.version}: repo expects version ${expectedVersion} (replayed or out-of-order watch state)`,
        when: pollAt,
      });
      continue;
    }
    const existing = repo.getMeeting(meetingId);
    const meeting: Meeting = repo.upsertMeeting({
      ...existing,
      id: meetingId,
      bodyId: body.id,
      start: record.start,
      meetingType: record.meetingType,
      sourceIds: { ...existing?.sourceIds, [record.platform]: record.sourceId },
    });

    const rawText = snapshots.get(event.sourceId)?.text ?? "";
    let notice = toNotice(meetingId, event.sourceId, event, rawText);

    let result: ArchiveResult;
    try {
      result = await archive(notice.url);
    } catch (err) {
      result = { ok: false, reason: `archive threw: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (result.ok) {
      notice = { ...notice, archiveUrl: result.archiveUrl, archiveTime: result.archiveTime };
    } else {
      archiveFailures.push({ noticeId: notice.id, url: notice.url, reason: result.reason });
      repo.audit({ who: "collector", what: `archive unavailable notice=${notice.id}: ${result.reason}`, when: pollAt });
    }

    notice = repo.addNotice(notice);
    newNotices.push(notice);

    const check = repo.addCheck(checkTiming(notice, meeting, pack, body.timeZone, { bodyType: body.type }));
    checks.push(check);

    if (needsReview(check)) {
      const rule = candidateRules(meeting, pack, { bodyType: body.type })[0];
      const flag = repo.addFlag({
        id: `${check.id}:flag`,
        checkId: check.id,
        status: "draft",
        publicText: buildFlagText({ check, pack, rule, timeZone: body.timeZone }),
        createdAt: pollAt,
      });
      draftFlags.push(flag);
    }
  }

  return { watchState: observed.state, newNotices, checks, draftFlags, errors, archiveFailures };
}
