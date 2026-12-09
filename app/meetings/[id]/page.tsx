import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeededRepo } from "@/data/seed";
import { Badge, UnderReviewTag } from "@/components/Badge";
import { MeetingBadges } from "@/components/MeetingBadges";
import { checksForMeeting, publicFlagsForMeeting, underReviewCheckIds } from "@/components/lookup";
import { formatDateTime, MEETING_TYPE_WORDS, readingWords } from "@/components/format";

export const dynamic = "force-dynamic";

interface TimelineRow {
  at: string | null;
  label: string;
  note?: string;
}

export default function MeetingPage({ params }: { params: { id: string } }) {
  const repo = getSeededRepo();
  const meeting = repo.getMeeting(decodeURIComponent(params.id));
  if (!meeting) notFound();
  const body = repo.getBody(meeting.bodyId);
  if (!body) notFound();

  const tz = body.timeZone;
  const { firstNotice, byKind } = checksForMeeting(repo, meeting);
  const notices = repo.listNoticesForMeeting(meeting.id);
  const flags = publicFlagsForMeeting(repo, meeting);
  const underReview = underReviewCheckIds(repo, meeting);
  const timing = byKind.timing;
  // Under review: no result, no reason and no deadline readings until two volunteers approve.
  const timingAwaitingReview = timing !== undefined && underReview.has(timing.id);

  const details = (timing?.details ?? {}) as {
    readings?: Array<{ label?: string; deadline?: string }>;
    reason?: string;
    physicalPostingNote?: string;
  };

  const rows: TimelineRow[] = [];
  if (firstNotice) {
    rows.push({ at: firstNotice.lastSeenAbsent, label: "Last seen absent", note: "The last check when the agenda was not online yet." });
    rows.push({ at: firstNotice.firstSeen, label: "First seen", note: "The first check when the agenda was online." });
  }
  const readings = timingAwaitingReview ? [] : (details.readings ?? []);
  readings.forEach((r, i) => {
    rows.push({ at: r.deadline ?? null, label: readingWords(i, readings.length) });
  });
  rows.push({ at: meeting.start, label: "Meeting starts" });
  rows.sort((a, b) => (a.at ? new Date(a.at).getTime() : 0) - (b.at ? new Date(b.at).getTime() : 0));

  return (
    <>
      <p>
        <Link href={`/bodies/${encodeURIComponent(body.id)}`}>Back to {body.name}</Link>
      </p>
      <h1>
        {body.name}: {MEETING_TYPE_WORDS[meeting.meetingType] ?? "Meeting"}
      </h1>
      <p>{formatDateTime(meeting.start, tz)}</p>
      <MeetingBadges byKind={byKind} underReviewCheckIds={underReview} />

      {flags.length > 0 ? (
        <section className="card" aria-labelledby="flags-heading">
          <h2 id="flags-heading">Reviewed findings</h2>
          <ul>
            {flags.map((f) => (
              <li key={f.id}>
                <Link href={`/flags/${encodeURIComponent(f.id)}`}>See the evidence card and the government&apos;s reply</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">Posting timeline</h2>
        {firstNotice ? null : <p>No agenda for this meeting has been seen online yet.</p>}
        <ol className="card">
          {rows.map((r, i) => (
            <li key={i}>
              <strong>{r.label}:</strong> {formatDateTime(r.at, tz)}
              {r.note ? <span className="muted"> ({r.note})</span> : null}
            </li>
          ))}
        </ol>
        {readings.length > 1 ? (
          <p>This rule can be counted more than one way, so each reading of the deadline is shown.</p>
        ) : null}
        {timing && !timingAwaitingReview && details.reason ? <p>{details.reason}</p> : null}
        {timingAwaitingReview ? (
          <p>
            <UnderReviewTag label="Timing" /> Two volunteers must review this before a result or the deadline is shown.
          </p>
        ) : null}
        {timing ? (
          <p className="muted">
            Rule:{" "}
            {timing.ruleCiteUrl ? (
              <a href={timing.ruleCiteUrl} rel="noopener noreferrer">
                {timing.ruleCite}
              </a>
            ) : (
              timing.ruleCite
            )}
            . {details.physicalPostingNote}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading">Agenda summary</h2>
        <p>
          <Badge result="cant_tell" detail="AI reader not configured" /> No plain-language summary is available, because the
          AI reader is not set up in this demo.
        </p>
      </section>

      <section aria-labelledby="items-heading">
        <h2 id="items-heading">Agenda items</h2>
        {meeting.items && meeting.items.length > 0 ? (
          <ol>
            {meeting.items.map((it) => (
              <li key={it.id}>
                <p>
                  <q>{it.text}</q>
                  {it.isClosedSession ? (
                    <>
                      {" "}
                      <span className="muted">
                        (closed session{it.statedClosedSessionReason ? `; stated reason: “${it.statedClosedSessionReason}”` : "; no reason stated"})
                      </span>
                    </>
                  ) : null}
                </p>
                <p>
                  {(() => {
                    const label = it.isClosedSession ? "Closed session" : "Clarity";
                    const c = byKind[it.isClosedSession ? "closed_session" : "clarity"];
                    if (c && underReview.has(c.id)) return <UnderReviewTag label={label} />;
                    return <Badge label={label} result={c?.result ?? "cant_tell"} detail={c ? undefined : "AI reader not configured"} />;
                  })()}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p>No agenda items recorded.</p>
        )}
      </section>

      <section aria-labelledby="versions-heading">
        <h2 id="versions-heading">Saved versions of the agenda</h2>
        {notices.length === 0 ? (
          <p>None yet.</p>
        ) : (
          <ul>
            {notices.map((n) => (
              <li key={n.id}>
                Version {n.version}, first seen {formatDateTime(n.firstSeen, tz)}.{" "}
                <a href={n.url} rel="noopener noreferrer">
                  Source page
                </a>
                {n.archiveUrl ? (
                  <>
                    {" · "}
                    <a href={n.archiveUrl} rel="noopener noreferrer">
                      Archived copy
                    </a>
                  </>
                ) : (
                  " · Not archived"
                )}
                <br />
                <span className="muted">SHA-256: </span>
                <span className="hash">{n.sha256}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p>
        <strong>Not legal advice.</strong> NoticeCheck compares what it saw on the website with the state rule.
      </p>
    </>
  );
}
