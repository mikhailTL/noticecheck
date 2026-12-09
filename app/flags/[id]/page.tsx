import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeededRepo } from "@/data/seed";
import { Badge } from "@/components/Badge";
import { EvidenceCard } from "@/components/EvidenceCard";
import { isPublicFlag } from "@/components/lookup";
import { formatDate, formatDateTime } from "@/components/format";

export const dynamic = "force-dynamic";

export default function FlagPage({ params }: { params: { id: string } }) {
  const repo = getSeededRepo();
  const flag = repo.getFlag(decodeURIComponent(params.id));
  // Drafts and rejected flags are never public (spec F09, 9.6).
  if (!isPublicFlag(flag)) notFound();
  const check = repo.getCheck(flag.checkId);
  if (!check) notFound();
  const notice = repo.getNotice(check.noticeId);
  if (!notice) notFound();
  const meeting = repo.getMeeting(notice.meetingId);
  if (!meeting) notFound();
  const body = repo.getBody(meeting.bodyId);
  if (!body) notFound();

  const tz = body.timeZone;
  const approvals = repo.listReviewsForFlag(flag.id).filter((r) => r.decision === "approve");
  const reviewers = new Set(approvals.map((r) => r.reviewer));
  const lastApproval = approvals.map((r) => r.createdAt).sort().at(-1);
  const replies = repo.listRepliesForFlag(flag.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const aiNote = typeof check.details.aiNote === "string" ? check.details.aiNote : null;

  return (
    <>
      <p>
        <Link href={`/meetings/${encodeURIComponent(meeting.id)}`}>Back to the meeting</Link>
      </p>
      <h1>
        {body.name}: notice for the {formatDateTime(meeting.start, tz)} meeting
      </h1>
      <p>
        <Badge label="Timing" result={check.result} />
        {flag.status === "resolved" ? <span className="muted"> Resolved: the body posted a reply or a correction.</span> : null}
      </p>

      <section className="card" aria-labelledby="finding-heading">
        <h2 id="finding-heading">What NoticeCheck found</h2>
        <p>{flag.publicText}</p>
        <p className="muted">
          Reviewed by {reviewers.size} volunteer{reviewers.size === 1 ? "" : "s"}
          {lastApproval ? ` (latest approval ${formatDate(lastApproval, tz)})` : ""}.{" "}
          {replies.length === 0 ? `${body.name} has not replied yet.` : `${body.name} has replied (see below).`}
        </p>
      </section>

      <EvidenceCard check={check} notice={notice} snapshots={repo.listNoticesForMeeting(meeting.id)} timeZone={tz} aiNote={aiNote} />

      <section aria-labelledby="replies-heading">
        <h2 id="replies-heading">Government replies</h2>
        {replies.length === 0 ? (
          <p>No reply yet. A verified clerk can post a reply or a correction here.</p>
        ) : (
          <ul className="plain-list">
            {replies.map((r) => (
              <li key={r.id} className="card">
                <p>
                  <strong>Verified clerk for {body.name}</strong>, {formatDateTime(r.createdAt, tz)}
                </p>
                <blockquote>{r.text}</blockquote>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p>
        <strong>Not legal advice.</strong> If you have concerns about this meeting, you can ask the clerk or speak at public
        comment. See the <Link href={`/rules#${body.state}`}>rules library</Link> for the rule and where complaints go.
      </p>
    </>
  );
}
