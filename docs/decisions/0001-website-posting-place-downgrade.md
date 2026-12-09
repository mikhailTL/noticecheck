# 0001: When to downgrade a timing Possible issue to a Note

- Status: accepted, option 1 (owner decision, 2026-12-09)
- Date: 2026-12-09
- Decides: product owner (Mitran)
- Code: `src/rules/evaluate.ts` (downgrade block), `websiteIsLegalPostingPlace` in `src/rules/packs/*.json`

## Context

NoticeCheck sees only the website. In many states the legal posting place is a
physical bulletin board or a place the clerk designates, and the website is extra.
A notice that appeared late online may have been posted on time on the board.

Each timing rule has `websiteIsLegalPostingPlace`: `"yes"`, `"no"` or `"unconfirmed"`.
Current values:

| State | Rule | Value |
|---|---|---|
| FL | reasonable notice (286.011) | unconfirmed |
| FL | school board 2 days (1001.372(2)(c)) | yes |
| CA | regular 72 h, special 24 h | yes |
| CA | emergency 1 h | unconfirmed |
| TX | 3 business days, emergency 1 h | yes |
| MA | 48 h excl. weekends/holidays; emergency | unconfirmed |
| NY | 72 h (104(1)); reasonable (104(2)) | unconfirmed |

## The conflict

- `HANDOFF.md` step 2: "If `websiteIsLegalPostingPlace` isn't "yes", downgrade
  possible_issue to `note`."
- Spec 6.2, last bullet: "states where the website is not the legal posting place get
  Note instead of Possible issue." This reads most naturally as applying to `"no"`.
- Spec 5.3 and the 6.3 input/output example show the Massachusetts case (Monday 7:00 PM
  meeting, first seen Friday 3:00 PM, last seen absent 2:00 PM, deadline Thursday
  7:00 PM) as a **Possible issue**.

The code follows HANDOFF. Because MA is `"unconfirmed"`, the 6.3 example is reported as
`result: "note"` with `details.downgradedFrom: "possible_issue"`. The engine still
computes the raw result, so nothing is lost, but the public word differs from the spec
example.

The downgrade reaches only fixed rules whose value is not "yes": MA 48 hours, NY 72
hours and CA emergency 1 hour. FL's reasonable-notice rule never reaches it, because
`reasonable_no_number` rules return `note` before any deadline is computed.

A downgraded result also contradicts spec 5.2's definition of Note ("worth knowing,
but no rule with a number applies"). In these cases a rule with a number does apply;
the Note really means "the website copy was late, and the legal posting place is not
confirmed". Whichever option is chosen, either spec 5.2 needs a wording change or
these cases need a different word (for example Can't tell with a posting-place
reason).

## Options

1. **Downgrade unless "yes" (current).**
   - For: the most cautious public wording. A flag never says Possible issue when the
     notice may have been on time on a board NoticeCheck cannot see. Fits "Can't tell
     over guessing" and the careful-words principle (spec 8.1).
   - Against: MA and NY, two of five pilot states, can never produce a timing Possible
     issue. The flagship example in the spec becomes a Note. Lower usefulness for
     residents in those states.
2. **Downgrade only on "no".**
   - For: matches spec 5.3/6.3 and a literal reading of 6.2. MA and NY late-online
     notices become Possible issue drafts, still behind two human reviews and the
     physical-posting caveat on every flag.
   - Against: publishes a stronger word while the posting-place question is open.
     If the website turns out not to be a legal posting place in MA, published flags
     would need to be revised.
3. **Confirm the MA and NY posting rules, then set "yes" (or "no") where supported.**
   - For: removes the ambiguity with evidence instead of a policy choice. MA:
     current 940 CMR 29.03 and the AG guide (unreachable in the first run, spec 17).
     NY: Public Officers Law 104 and Committee on Open Government guidance on website
     posting.
   - Against: research time; the answer may differ by body or be "website is
     additional only", which leaves the question open. Can be done alongside 1 or 2.

## Decision

The owner chose **option 1: keep the downgrade** whenever `websiteIsLegalPostingPlace`
is not `"yes"`. A late online notice in MA, NY, or a CA emergency is published as a
Note, with `details.downgradedFrom: "possible_issue"` kept for reviewers and the
evidence card.

Follow-ups:
- Spec 5.2's definition of Note ("no rule with a number applies") and the 5.3 / 6.3
  MA example (shown as Possible issue) no longer match the product. The spec needs a
  wording update to say a Note also covers "late online, but the legal posting place
  is not confirmed".
- Option 3 (confirming the MA and NY posting rules) is still worth doing; it can
  turn a rule's value to `"yes"` with a citable source, which would end the downgrade
  for that rule.

The code already does this. Tests for MA/NY should assert both `result: "note"` and
`downgradedFrom: "possible_issue"`, so switching to option 2 is a one-line change in
`evaluate.ts` plus updating those assertions.

## What would change it

- The owner picks option 2 (a product wording decision, spec 14.1).
- Option 3 research finds a citable source for MA or NY. Update the pack value,
  `lastVerified`, and the tests; note the source in spec section 17.
