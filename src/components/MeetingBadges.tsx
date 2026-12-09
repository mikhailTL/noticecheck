import * as React from "react";
import type { CheckKind, CheckResult } from "@/types";
import { Badge, UnderReviewTag } from "./Badge";

const LABELS: Array<[CheckKind, string]> = [
  ["timing", "Timing"],
  ["clarity", "Clarity"],
  ["closed_session", "Closed session"],
];

/**
 * The three badges shown for every meeting (spec 5.1 screen 2).
 * Checks in underReviewCheckIds (see lookup.underReviewCheckIds) show the
 * neutral "Under review" marker instead of a result badge: their result is not
 * public until two volunteers approve it (spec 5.2, F09).
 */
export function MeetingBadges({
  byKind,
  underReviewCheckIds,
}: {
  byKind: Partial<Record<CheckKind, CheckResult>>;
  underReviewCheckIds: ReadonlySet<string>;
}) {
  return (
    <ul className="badge-row" aria-label="Check results">
      {LABELS.map(([kind, label]) => {
        const check = byKind[kind];
        return (
          <li key={kind}>
            {check && underReviewCheckIds.has(check.id) ? (
              <UnderReviewTag label={label} />
            ) : check ? (
              <Badge label={label} result={check.result} />
            ) : kind === "timing" ? (
              <Badge label={label} result="cant_tell" detail="no notice seen yet" />
            ) : (
              <Badge label={label} result="cant_tell" detail="AI reader not configured" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default MeetingBadges;
