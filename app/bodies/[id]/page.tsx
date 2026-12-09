import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeededRepo } from "@/data/seed";
import { PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { MeetingBadges } from "@/components/MeetingBadges";
import { checksForMeeting, publicFlagsForMeeting, underReviewCheckIds } from "@/components/lookup";
import { formatDateTime, MEETING_TYPE_WORDS, STATE_NAMES } from "@/components/format";
import type { Body, Meeting } from "@/types";
import type { Repo } from "@/data/repoTypes";

export const dynamic = "force-dynamic";

function MeetingList({ repo, body, meetings }: { repo: Repo; body: Body; meetings: Meeting[] }) {
  return (
    <ul className="plain-list">
      {meetings.map((m) => {
        const { byKind } = checksForMeeting(repo, m);
        const flags = publicFlagsForMeeting(repo, m);
        return (
          <li key={m.id} className="card">
            <h3>
              <Link href={`/meetings/${encodeURIComponent(m.id)}`}>{formatDateTime(m.start, body.timeZone)}</Link>
            </h3>
            <p className="muted">{MEETING_TYPE_WORDS[m.meetingType] ?? "Meeting"}</p>
            <MeetingBadges byKind={byKind} underReviewCheckIds={underReviewCheckIds(repo, m)} />
            {flags.length > 0 ? (
              <p>
                {flags.map((f) => (
                  <Link key={f.id} href={`/flags/${encodeURIComponent(f.id)}`}>
                    See the reviewed evidence for this meeting
                  </Link>
                ))}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export default function BodyPage({ params }: { params: { id: string } }) {
  const repo = getSeededRepo();
  const body = repo.getBody(decodeURIComponent(params.id));
  if (!body) notFound();

  const now = Date.now();
  const all = repo.listMeetingsForBody(body.id).sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const upcoming = all.filter((m) => new Date(m.start).getTime() >= now);
  const past = all.filter((m) => new Date(m.start).getTime() < now).reverse();
  // Every shown timing result carries the physical-posting caveat (spec 6.1); under-review checks show no result.
  const showsTimingResult = all.some((m) => {
    const t = checksForMeeting(repo, m).byKind.timing;
    return t !== undefined && !underReviewCheckIds(repo, m).has(t.id);
  });

  return (
    <>
      <p>
        <Link href="/">Back to search</Link>
      </p>
      <h1>{body.name}</h1>
      <p className="muted">
        {STATE_NAMES[body.state] ?? body.state}. Times are shown in the body&apos;s local time. Rules used:{" "}
        <Link href={`/rules#${body.state}`}>{STATE_NAMES[body.state] ?? body.state} rules</Link>.
      </p>
      <p className="muted">Email alerts for this body are not part of this demo yet.</p>

      <section aria-labelledby="upcoming-heading">
        <h2 id="upcoming-heading">Upcoming meetings</h2>
        {upcoming.length === 0 ? <p>No upcoming meetings found.</p> : <MeetingList repo={repo} body={body} meetings={upcoming} />}
      </section>

      {past.length > 0 ? (
        <section aria-labelledby="past-heading">
          <h2 id="past-heading">Recent meetings</h2>
          <MeetingList repo={repo} body={body} meetings={past} />
        </section>
      ) : null}

      {showsTimingResult ? (
        <p className="muted" data-caveat="physical-posting">
          {PHYSICAL_POSTING_NOTE}
        </p>
      ) : null}

      <section aria-labelledby="key-heading">
        <h2 id="key-heading">What the badges mean</h2>
        <dl className="facts">
          <dt>Meets the rule</dt>
          <dd>The evidence shows the rule was met.</dd>
          <dt>Note</dt>
          <dd>Worth knowing, but no rule with a number applies, or the website is not confirmed as the legal posting place.</dd>
          <dt>Possible issue</dt>
          <dd>The evidence suggests a rule may not have been met. A person has reviewed it, and the body may reply.</dd>
          <dt>Can&apos;t tell</dt>
          <dd>Data is missing, or the rule can be read more than one way.</dd>
          <dt>Under review</dt>
          <dd>Not a result. NoticeCheck found something that two volunteers must review before any result is shown.</dd>
        </dl>
      </section>
    </>
  );
}
