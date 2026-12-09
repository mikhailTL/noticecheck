import * as React from "react";
import Link from "next/link";

export const metadata = { title: "How NoticeCheck works | NoticeCheck" };

export default function HowItWorksPage() {
  return (
    <>
      <h1>How NoticeCheck works</h1>
      <p>
        NoticeCheck watches the websites of city councils, county boards and school boards. It saves each meeting agenda
        when it first appears, then compares the posting time and the agenda with the state&apos;s open-meetings rules.
        Results describe notices, never people.
      </p>

      <h2>The steps</h2>
      <ol>
        <li>
          <strong>Collect.</strong> NoticeCheck checks each body&apos;s website on a schedule. It records the last time an
          agenda was not online and the first time it was, and saves every version with a SHA-256 hash.
        </li>
        <li>
          <strong>Timing check (no AI).</strong> Fixed rules compute the posting deadline from the meeting time and the
          state rule, counting hours, business days, weekends and holidays. AI never computes dates.
        </li>
        <li>
          <strong>Reading checks (AI).</strong> An AI model reads agenda items to judge whether each is clear enough, and
          matches closed-session items to the purposes the state allows. It also writes plain-language summaries.
        </li>
        <li>
          <strong>Code checks.</strong> Every AI answer must match a fixed format, and any agenda text it quotes must appear
          word for word in the saved agenda. Otherwise the answer is thrown away and the result is Can&apos;t tell.
        </li>
        <li>
          <strong>People review.</strong> Two different trained volunteers must approve a finding before anyone outside
          the team can see it. The government can reply on every public finding.
        </li>
      </ol>

      <h2>Where AI is used, and where it is not</h2>
      <ul>
        <li>Used for: agenda clarity, closed-session reasons, and plain-language summaries.</li>
        <li>Not used for: deadlines, dates, deciding what is published, or anything about the people who use this site.</li>
        <li>
          In this demo the AI reader is not configured, so Clarity and Closed session results read &ldquo;Can&apos;t tell
          &mdash; AI reader not configured&rdquo;. NoticeCheck never invents a result when the AI is not available.
        </li>
      </ul>

      <h2>Measured error rates</h2>
      <p>
        These numbers come from labeled test sets and are published here once they are measured. None has been measured
        yet, so none is shown.
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">Target</th>
              <th scope="col">Measured</th>
              <th scope="col">Date measured</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Agenda clarity: precision of &ldquo;Vague&rdquo;</td>
              <td>At least 0.85</td>
              <td>Not measured yet</td>
              <td>Not measured yet</td>
            </tr>
            <tr>
              <td>Agenda clarity: recall of &ldquo;Vague&rdquo;</td>
              <td>At least 0.70</td>
              <td>Not measured yet</td>
              <td>Not measured yet</td>
            </tr>
            <tr>
              <td>Closed-session purpose matching: accuracy</td>
              <td>At least 0.90</td>
              <td>Not measured yet</td>
              <td>Not measured yet</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Limits</h2>
      <ul>
        <li>
          NoticeCheck can only see the website, not any physical bulletin board where a notice may also have been posted.
          In some states the website is not the legal posting place, so a late website posting is shown as a Note.
        </li>
        <li>
          Posting times are known only within a window: between the last check when the agenda was not online and the
          first check when it was. If the deadline falls inside that window, the result is Can&apos;t tell.
        </li>
        <li>
          Some rules can be read more than one way (for example, whether the posting day counts toward Texas business
          days). When the readings disagree, the result is Can&apos;t tell.
        </li>
        <li>
          Holidays: US federal holidays and Massachusetts Patriots&apos; Day are always counted as holidays. Texas state
          holidays and Suffolk County days in Massachusetts may be holidays, and in Texas, Columbus Day and holidays moved
          off a weekend may be business days. When one of these doubtful days changes the deadline, the result is
          Can&apos;t tell.
        </li>
        <li>Rules change. Each rule shows the date a person last checked it in the <Link href="/rules">rules library</Link>.</li>
      </ul>

      <h2>The four result words</h2>
      <dl className="facts">
        <dt>Meets the rule</dt>
        <dd>The evidence shows the rule was met.</dd>
        <dt>Note</dt>
        <dd>Worth knowing, but no rule with a number applies (for example Florida&apos;s &ldquo;reasonable notice&rdquo;).</dd>
        <dt>Possible issue</dt>
        <dd>The evidence suggests a rule may not have been met. A person has reviewed it. The body may reply.</dd>
        <dt>Can&apos;t tell</dt>
        <dd>Data is missing or the rule can be read more than one way.</dd>
      </dl>

      <h2>Not legal advice</h2>
      <p>
        NoticeCheck is an information tool. It is not legal advice, and it does not decide whether anyone followed the
        law. Only a court or the state&apos;s enforcement office can do that.
      </p>

      <h2>Report a mistake</h2>
      <p>
        If a result looks wrong, tell the clerk of the body and the NoticeCheck team. Government clerks can post a reply
        or a correction on any public finding. A reporting address is not set up in this demo.
      </p>
    </>
  );
}
