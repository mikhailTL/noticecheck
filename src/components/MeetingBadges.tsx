import * as React from "react";
import type { CheckKind, CheckResult } from "@/types";
import { Badge } from "./Badge";

const LABELS: Array<[CheckKind, string]> = [
  ["timing", "Timing"],
  ["clarity", "Clarity"],
  ["closed_session", "Closed session"],
];

/**
 * The three badges shown for every meeting (spec 5.1 screen 2).
 * A "Possible issue" is shown only after people have reviewed it (spec 5.2,
 * F09): pass the ids of checks that have a public flag in reviewedCheckIds.
 * Until then it shows the Can't tell badge with "under review" as its reason,
 * so the public only ever sees the four result words (spec 5.2).
 */
export function MeetingBadges({
  byKind,
  reviewedCheckIds,
}: {
  byKind: Partial<Record<CheckKind, CheckResult>>;
  reviewedCheckIds: ReadonlySet<string>;
}) {
  return (
    <ul className="badge-row" aria-label="Check results">
      {LABELS.map(([kind, label]) => {
        const check = byKind[kind];
        return (
          <li key={kind}>
            {check && check.result === "possible_issue" && !reviewedCheckIds.has(check.id) ? (
              <Badge label={label} result="cant_tell" detail="under review" />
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
