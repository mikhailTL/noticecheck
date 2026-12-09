import * as React from "react";

import { listRulePacks } from "@/rules/loadPack";
import { formatDate, MEETING_TYPE_WORDS, STATE_NAMES } from "@/components/format";
import type { TimingRule } from "@/types";

export const metadata = { title: "Rules library | NoticeCheck" };

function Cite({ cite, url }: { cite: string; url?: string }): React.ReactNode {
  if (url) {
    return (
      <a href={url} rel="noopener noreferrer">
        {cite}
      </a>
    );
  }
  return (
    <>
      {cite} <span className="muted">(no link on file)</span>
    </>
  );
}

function timingSummary(r: TimingRule): string {
  if (r.kind === "reasonable_no_number" || !r.minNotice) {
    return "Reasonable notice, with no fixed number. NoticeCheck reports the notice given and can only return Note, never Possible issue.";
  }
  const mn = r.minNotice;
  const unit = mn.unit === "hours" ? "hours" : mn.unit === "business_days" ? "business days" : "calendar days";
  const excl = mn.exclude?.length
    ? `, not counting ${mn.exclude.map((e) => (e === "legal_holiday" ? "legal holidays" : `${e[0]!.toUpperCase()}${e.slice(1)}s`)).join(", ").replace(/, ([^,]*)$/, " and $1")}`
    : "";
  const day =
    mn.postingDayCounts === undefined && mn.unit !== "hours"
      ? " The law does not say whether the posting day counts, so NoticeCheck tries both readings and says Can't tell when they disagree."
      : "";
  const ahead =
    r.appliesOnlyIfScheduledAheadDays !== undefined
      ? ` Applies only to meetings scheduled at least ${r.appliesOnlyIfScheduledAheadDays} days ahead.`
      : "";
  return `At least ${mn.value} ${unit} before the meeting${excl}.${ahead}${day}`;
}

const WEBSITE_WORDS: Record<TimingRule["websiteIsLegalPostingPlace"], string> = {
  yes: "Yes",
  no: "No. A late website posting is reported as a Note.",
  unconfirmed: "Not confirmed. A late website posting is reported as a Note.",
};

export default function RulesPage() {
  const packs = listRulePacks();
  return (
    <>
      <h1>Rules library</h1>
      <p>
        Every rule NoticeCheck uses, with its citation and the date a person last checked it against the law. Rules are kept
        as data, not code. These are plain summaries, not legal advice.
      </p>
      <nav aria-label="States">
        <ul>
          {packs.map((p) => (
            <li key={p.state}>
              <a href={`#${p.state}`}>{STATE_NAMES[p.state] ?? p.state}</a>
            </li>
          ))}
        </ul>
      </nav>

      {packs.map((p) => (
        <section key={p.state} id={p.state} aria-labelledby={`h-${p.state}`} className="card" data-state={p.state}>
          <h2 id={`h-${p.state}`}>{STATE_NAMES[p.state] ?? p.state}</h2>
          <p>{p.law}</p>
          <p>
            <strong>Last verified:</strong> <span data-last-verified="">{formatDate(p.lastVerified)}</span>
          </p>

          <h3>When the notice must be posted</h3>
          <ul>
            {p.timing.map((r, i) => (
              <li key={i} data-rule="timing">
                <p>
                  <strong>{MEETING_TYPE_WORDS[r.meetingType] ?? "Meeting"}s</strong>
                  {r.meetingType === "any" ? " (any type)" : ""}: {timingSummary(r)}
                </p>
                {r.appliesWhen?.bodyTypes ? (
                  <p>Applies only to: {r.appliesWhen.bodyTypes.map((b) => b.replace(/_/g, " ")).join(", ")}
                    {r.appliesWhen.meetingHeldAwayFromSuperintendentOffice ? ", for meetings held away from the superintendent's office" : ""}.
                  </p>
                ) : null}
                <p>Website is the legal posting place: {WEBSITE_WORDS[r.websiteIsLegalPostingPlace]}</p>
                {r.advisoryNote ? <p className="muted">{r.advisoryNote}</p> : null}
                <p>
                  Citation: <Cite cite={r.cite} url={r.citeUrl} />. Last verified {formatDate(p.lastVerified)}.
                </p>
              </li>
            ))}
          </ul>

          <h3>How detailed the agenda must be</h3>
          <div data-rule="agenda-detail">
            <p>{p.agendaDetail.description}</p>
            <p>
              Citation: <Cite cite={p.agendaDetail.cite} url={p.agendaDetail.citeUrl} />. Last verified{" "}
              {formatDate(p.lastVerified)}.
            </p>
          </div>

          <h3>Closed sessions</h3>
          <div data-rule="closed-session">
            {p.closedSession.note ? <p>{p.closedSession.note}</p> : null}
            <p>
              {p.closedSession.requiresCitationOrAnnouncement
                ? "The body must cite or announce the reason before closing the meeting."
                : "No citation or announcement requirement is recorded."}
            </p>
            <p>
              Citation: <Cite cite={p.closedSession.allowedPurposesCite} url={p.closedSession.citeUrl} />. Last verified{" "}
              {formatDate(p.lastVerified)}.
            </p>
          </div>

          <h3>What you can do</h3>
          <div data-rule="remedy">
            <p>{p.remedy.description}</p>
            <p>
              Citation: <Cite cite={p.remedy.cite} url={p.remedy.citeUrl} />. Last verified {formatDate(p.lastVerified)}.
            </p>
            <p>
              You can ask the clerk, or speak at public comment. NoticeCheck does not file anything for you.
            </p>
          </div>
        </section>
      ))}
    </>
  );
}
