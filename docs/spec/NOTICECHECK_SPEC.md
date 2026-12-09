# NoticeCheck: feature list, specs and scope

Version 1, December 8, 2026. Written for the NFTE World Series of Innovation (WSI) 2026, EY Responsible AI Challenge (SDG 16). This is a product and technical spec, not the WSI entry and not legal advice. The entry must be mostly in your own words, with AI help disclosed (section 11).

## 0. At a glance

NoticeCheck watches the public meeting notices and agendas that city councils, county commissions and school boards post online. It records when each notice first appeared, then checks it against that state's open-meetings law: was it posted early enough, does each agenda item say enough for a resident to know what will be decided, and is every closed-door session tied to a reason the law allows? Anything that looks wrong becomes a "possible issue" with its evidence attached. A trained volunteer reviews it before the public sees it, and the government can reply. Fixed rules handle all dates and deadlines; AI only reads agenda wording.

The first version covers five states: Florida (home state), California, Texas, Massachusetts and New York. It reads data first from Legistar, which publishes a public API, then from CivicPlus Agenda Center pages.

## 1. Problem and challenge fit

### 1.1 The problem
Open-meetings laws only protect residents if notices go up on time and say what will be decided. Checking that today means a person reading every agenda by hand, and fewer people can do that. About 50 million Americans have limited or no access to local news, and the number of news-desert counties rose to 213 (Medill, October 20, 2025). Meanwhile there were 90,837 local governments in the US in 2022, including 12,546 independent school districts (US Census Bureau, Census of Governments, Table 1). In Massachusetts, whose Attorney General publishes yearly figures (other states were not searched), the Attorney General received 395 open-meeting complaints in 2025 (364 in 2024). A violation was found in about 56 percent of the complaints reviewed, and the most common one was a meeting notice that was not specific enough (AG press release, February 2, 2026, as read by the research subagent; the full report PDF gives different counts and could not be opened, see section 17).

### 1.2 How it answers the EY brief
The EY brief asks entrants to find who is left out, see how AI is or is not used in public services, design something fairer, and plan how to reach people and measure impact. NoticeCheck helps residents who have no reporter covering their council or school board, and especially parents and non-English speakers who cannot read every agenda. It uses AI in a narrow, checkable way, with people kept in charge. Its goal of open, accountable local government is SDG 16.

### 1.3 Where the spec feeds the WSI form (you write the answers yourself)
| Entry form part | Judges' weight | Spec sections to draw on |
|---|---|---|
| Part I: name and challenge | part of 15% + 10% | 0, 1.2 |
| Part II: who has the problem, what need | 20% | 1.1, 2 |
| Part III: the idea, how it works, what is different | 25% + 15% + 10% + 10% | 4, 6, 7, 8, 15 |
| Part IV: best funder type, how it is sustained | 10% | 13.2 (sustainability), 2 (clerks as users) |
| Part V: what you learned, one thing to explore | 10% | 17 (gaps) |
Weights are from the WSI Judges' Rubric 2026 (re-read December 8, 2026). The first round is a written form only: no working app, video or slides are required, and the optional image upload is not scored.

## 2. Users

| User | Who | What they need from NoticeCheck |
|---|---|---|
| Resident | A parent in Sarasota County who wants to know before the school board votes on bus routes | Plain-language alerts, and a clear note when a notice looks late or vague |
| Local reporter or student journalist | Covers several bodies with little time | One page per body with every possible issue and its evidence |
| Volunteer reviewer | Trained member of a civic group (for example a League of Women Voters chapter or a school civics club) | A queue of draft flags with the rule, evidence and AI note, to approve or reject |
| Clerk or board secretary | Writes and posts the agenda | A pre-flight check before posting, and a way to answer a flag |

Clerks are users, not targets. The pre-flight checker helps a government get a notice right before it is posted, which helps residents more than catching a problem afterward.

## 3. Scope

### 3.1 First version (pilot)
Five state rule packs (FL, CA, TX, MA, NY); Legistar and CivicPlus Agenda Center collectors; timing, clarity and closed-session checks; evidence cards; review queue; government replies; English and Spanish resident summaries; email alerts; the clerk pre-flight checker; rules and transparency pages. Pilot target: about 10 bodies in Florida and one other state.

### 3.2 Later
More states and platforms (BoardDocs, PrimeGov/Granicus OneMeeting, Simbli); body track records; data export; more languages.

### 3.3 Out of scope
Legal advice or legal conclusions; filing complaints for anyone; recording or transcribing meetings; checking minutes, votes or behavior in meetings; checking physical bulletin-board postings (the app can only see what is online); federal and state-agency bodies.

### 3.4 Do not build
- A score or ranking of individual officials or staff. Only notices and institutions are checked.
- Automatic public accusations: nothing is published without human review.
- Any feature that collects personal data about residents beyond an email address for alerts.
- Scraping that ignores robots.txt, logins or a site's rate limits.

## 4. Feature list

Ranking rubric: each feature is scored on Challenge fit, Resident value, Responsible-AI safety and Demo feasibility; 5 = strong on all four, 1 = weak on most. Priority: Must / Should / Could / Later.

| ID | Feature | What it does | Priority | Rank and reason | Acceptance test |
|---|---|---|---|---|---|
| F01 | Follow a body | Search a city, county or school district by name or ZIP code; follow it without an account (email only for alerts) | Must | 5: every other feature starts here and it is easy to demo | Searching "Sarasota County Schools" returns the body; following it lists its next meetings within 2 seconds |
| F02 | Notice watcher | Polls each followed body hourly; saves every agenda version with a SHA-256 hash; records "last seen absent" and "first seen" times | Must | 5: the evidence base for all checks, and simple code | Replaying a fixture feed where an agenda appears between two polls stores both times and one snapshot; a changed file creates a second version |
| F03 | Third-party timestamp | When a notice is first seen, asks the Internet Archive to capture it, as outside proof of when it was online | Should | 4: strong evidence, but depends on an outside service | For a test URL, the stored record gets an archive link and capture time, or a logged "archive unavailable" note with no crash |
| F04 | Timing check | Computes the legal deadline from the meeting time and the state rule (hours, business days, weekends, holidays), then compares it with the posting window | Must | 5: the core legal check, fully rule-based, easy to show | The rule test suite (at least 40 cases per state, built from the statute text) passes 100%; a Texas case that depends on how business days are counted returns "Can't tell" |
| F05 | Agenda clarity check | AI reads each agenda item and marks it Clear, Vague or Can't tell, with a two-sentence reason, using the state's detail rule (for example California's brief description of about 20 words; Texas treats "other business" as not enough) | Must | 5: answers the most common Massachusetts violation; AI is only a reader | On a labeled set of 200 real items, precision of "Vague" is at least 0.85 and recall at least 0.70 before any flag goes public |
| F06 | Closed-session reason check | AI matches each closed-session item to the state's list of allowed purposes and checks that the required citation or announcement detail is present | Must | 4: high value, but legal lists are long and error-prone | On 60 labeled closed-session items, matched-purpose accuracy is at least 0.90; an item with no stated reason is always flagged for review |
| F07 | Late-change tracker | Compares agenda versions and lists items added or changed after the posting deadline | Should | 4: catches "posted on time, then changed" | Two fixture versions where one item is added after the deadline produce exactly one late-change draft flag |
| F08 | Evidence card | Every draft flag shows the rule with its citation link, the posting window, snapshots, hash, archive link, the AI note, the confidence level and the rule's last-verified date | Must | 5: makes the check fair and checkable | Every flag in the end-to-end test renders all eight fields; a flag missing any field fails the test |
| F09 | Review queue | Trained volunteers approve, edit the wording of, or reject draft flags; two approvals are needed before a flag goes public | Must | 5: the main responsible-AI safeguard | A draft flag is invisible to the public until two different reviewer accounts approve it; a rejection records the reason |
| F10 | Plain-language summary | A short summary of each agenda in English and Spanish at about an 8th-grade reading level, with quoted item titles marked as quotes | Should | 4: reaches the people who are left out; AI output is reviewed | Summaries in the test set score at or below grade 8 on a readability check; every summary links to the original agenda |
| F11 | Alerts | Opt-in email: new agenda posted, approved possible issue, weekly digest; double opt-in; one-click unsubscribe | Should | 3: useful, but adds personal data to protect | Signing up sends one confirmation email; no alert goes out before confirmation; unsubscribing stops all mail and deletes the address within 30 days |
| F12 | What you can do | For each state: how to ask the clerk, speak at public comment, and where complaints go (for example Massachusetts: the body first, then the Attorney General's Division of Open Government) | Should | 4: turns information into action without the app accusing anyone | Each state page links to its statute and complaint route; no page offers to file anything |
| F13 | Government reply | A verified clerk can post a reply or a correction on any public flag; corrected flags are marked resolved | Must | 5: fairness and accuracy | A clerk reply appears on the flag within one minute; a resolved flag shows the date and the clerk's note |
| F14 | Clerk pre-flight | A clerk pastes or uploads a draft agenda and gets the same timing, clarity and closed-session warnings before posting | Should | 4: prevents problems instead of reporting them, and gives a path to paying users | Uploading a fixture agenda with one vague item returns one warning and nothing is saved or published |
| F15 | Body track record | On-time posting rate per body over time, for institutions only | Could | 3: useful, but easy to misread as a grade | The page shows counts and dates, no letter grades, and a note on what the numbers cannot show |
| F16 | Rules library | One page per state with every rule, its citation, a plain explanation and its last-verified date | Must | 4: transparency, and the base for F04 to F06 | Every rule in the rule packs appears on the page with a working citation link |
| F17 | How NoticeCheck works | Transparency page: where AI is used, measured error rates, limits, "not legal advice", how to report a mistake | Must | 5: central to responsible AI | The page shows the latest evaluation numbers from F05 and F06 and the date they were measured |
| F18 | Accessibility | WCAG 2.2 AA, keyboard and screen-reader use, works at phone width | Must | 4: inclusion is part of the brief | Automated accessibility scan reports no AA failures on the five main pages; manual keyboard test passes |
| F19 | Rule pack editor | Admins edit rules as data; each change needs two reviewers and passing rule tests | Should | 3: keeps rules current, but internal only | A rule change with a failing test cannot be published |
| F20 | Open data export | CSV of notices, checks and approved flags | Later | 2: helps researchers, but not needed for the pilot | Export of a pilot body opens in a spreadsheet with one row per notice |

## 5. Product specs

### 5.1 Main screens
1. Home and search: a search box (body name or ZIP), with "How NoticeCheck works" linked from the header.
2. Body page: upcoming meetings, each with three badges (Timing, Clarity, Closed session) showing Meets the rule, Possible issue, Note or Can't tell, plus a "Follow" button.
3. Meeting page: agenda summary (English or Spanish), item list with clarity results, and the posting timeline (last seen absent, first seen, deadline, meeting start).
4. Evidence card (F08) and government reply (F13).
5. Reviewer queue (signed-in reviewers only).
6. Clerk pre-flight (signed-in clerks only).
7. Rules library and How NoticeCheck works.

### 5.2 Result words (used everywhere, in this order of strength)
- Meets the rule: the evidence shows the rule was met.
- Note: worth knowing, but no rule with a number applies (for example Florida's "reasonable notice").
- Possible issue: the evidence suggests a rule may not have been met. A person has reviewed it. The body may reply.
- Can't tell: data is missing or the rule can be read more than one way.
The words "violation", "illegal" and "broke the law" never appear in app copy. Flags describe notices, never people.

### 5.3 Example flag text
"Possible issue: this agenda for a Monday 7:00 PM meeting was first seen online on Friday between 2:00 and 3:00 PM. Not counting the weekend, that is at most 29 hours of notice. Massachusetts requires notice at least 48 hours before, not counting Saturdays, Sundays and legal holidays (G.L. c. 30A, s. 20(b)). NoticeCheck can only see the website, not the bulletin board at town hall. Reviewed by 2 volunteers on [date]. The town has not replied yet."

### 5.4 Reviewer checklist (the written criteria for F09)
Approve only if: the rule citation matches the state and meeting type; the posting window is supported by two snapshots or a snapshot plus an archive capture; the AI note matches the item text; the wording follows 5.2; nobody's name appears in the flag text. Otherwise reject with a reason, or mark it Can't tell.

### 5.5 Design
Typography: one readable sans-serif family (for example the system UI font stack) at 16 px minimum body size, with a clear heading scale. Color: neutral background, dark text, and one civic blue accent; status colors must not be the only signal (each badge also has an icon and a word); WCAG 2.2 AA contrast. Motion: none except focus and loading indicators; respect reduced-motion settings.
Leave out: purple or neon gradients, glassmorphism, emoji as icons, red "VIOLATION" stamps or alarm styling, dark patterns, auto-playing anything, cream backgrounds with italic accent headlines, numbered "01/02/03" section labels, and pill-shaped buttons everywhere. Extend this list after the first mockup round.
Grading criteria for any design option: a first-time visitor finds the next meeting for their school board in under 30 seconds; every badge can be understood without color; every flag shows its evidence link without scrolling on a phone.

## 6. Rules engine

### 6.1 How it works
Rules are data (one JSON rule pack per state), and the engine is plain code with no AI. For each meeting it picks the rule for the meeting type, computes the deadline in the body's time zone, and compares it with the posting window from F02. A notice was posted somewhere between "last seen absent" and "first seen". If the whole window falls before the deadline, the result is Meets the rule. If the whole window falls after it, the result is Possible issue (draft). If the deadline falls inside the window, or the rule can be counted two ways, the result is Can't tell. Polling every hour keeps that window to about one hour.

### 6.2 State rules in the first version
All rules below were read on December 8, 2026. "Lead-checked" means the lead re-read the official page; "subagent" means a research subagent read it and the lead did not re-open it.

| State | Notice timing | Agenda detail | Closed sessions | Remedy | Source and check |
|---|---|---|---|---|---|
| Florida | "Reasonable notice" with no number of days (s. 286.011(1)). The Attorney General's 7-day suggestion for regular meetings and 24 hours for special meetings is advisory, and was seen only in a secondary slide deck. School boards: due public notice at least 2 days before a meeting held away from the superintendent's office, on the district website and in a newspaper or radio announcement (s. 1001.372(2)(c)). | No statutory rule | No general list; the attorney-client "shade" meeting on pending litigation has its own conditions (s. 286.011(8)) | Action outside a proper meeting is not binding; fines up to $500; attorney fees (s. 286.011(1)-(4)) | flsenate.gov 286.011 lead-checked; 1001.372 subagent |
| California (Brown Act) | Regular: agenda posted at least 72 hours before; special: 24 hours; emergency: 1 hour to media (Gov. Code 54954.2(a)(1), 54956, 54956.5). Posted publicly and on the website if the agency has one. | Brief general description of each item, generally no more than 20 words (54954.2(a)(1)(A)) | Listed categories with required agenda details (54954.5); items announced before closing (54957.7) | Action can be declared void after a written cure demand (54960.1) | california.public.law mirror, subagent; the official leginfo site refused access |
| Texas | At least three business days before the meeting, since September 1, 2025 (HB 1522; Gov. Code 551.043(a)); emergency: 1 hour (551.045); website posting for cities, counties and school districts (551.056) | Subject must inform the public; generic terms like "other business" are not enough (551.041; AG Handbook) | Listed exceptions (551.071 onward); the presiding officer must name the section relied on (551.101) | Action is voidable; criminal penalties for some closed meetings (551.141-.144) | HB 1522 enrolled text and AG Handbook 2026, lead-checked |
| Massachusetts | At least 48 hours before, not counting Saturdays, Sundays and legal holidays; emergency: as soon as reasonably possible (G.L. c. 30A s. 20(b)) | Date, time, place and the topics the chair reasonably expects to discuss (s. 20(b)); "sufficient specificity" wording comes from a 2010 copy of 940 CMR 29.03 (current text unconfirmed) | Ten listed purposes (s. 21(a)); the chair states the purpose, after an open-session roll-call vote (s. 21(b)) | Complaint to the body, then the AG; action can be nullified; fines up to $1,000 for intentional violations (s. 23) | malegislature.gov s. 20 lead-checked; s. 21 and s. 23 subagent |
| New York | 72 hours for meetings scheduled at least a week ahead; otherwise "a reasonable time prior" (Public Officers Law 104(1)-(2)) | No statutory agenda rule; documents to be discussed available at least 24 hours before when practicable (103(e)) | Eight listed purposes (105(1)(a)-(h)); a motion naming the general area, passed by a majority of the total membership | A court may void the action; an unintentional notice failure alone does not (107) | NY Committee on Open Government text (updated May 29, 2026), subagent |

What the engine does with the hard cases:
- Florida has no number, so timing results there are only Note ("Notice given: 3 days. Florida requires reasonable notice; the AG suggests 7 days."), never Possible issue.
- Texas does not define "business day" or say whether the posting day counts, so the engine runs both readings and returns Can't tell when they disagree.
- New York's 72-hour rule applies only to meetings scheduled at least a week ahead. The app cannot always know when a meeting was scheduled, so it uses Can't tell unless the meeting appears in a published calendar more than a week before.
- Physical posting cannot be seen. Every timing flag says so, and states where the website is not the legal posting place get Note instead of Possible issue.

### 6.3 Rule pack format (example)
```json
{
  "state": "MA",
  "law": "Open Meeting Law, G.L. c. 30A ss. 18-25",
  "lastVerified": "2026-12-08",
  "timing": [
    {
      "meetingType": "any",
      "minNotice": { "value": 48, "unit": "hours", "exclude": ["saturday", "sunday", "legal_holiday"] },
      "cite": "G.L. c. 30A s. 20(b)",
      "citeUrl": "https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIII/Chapter30A/Section20",
      "websiteIsLegalPostingPlace": "unconfirmed"
    }
  ],
  "agendaDetail": { "rule": "topics_reasonably_anticipated", "cite": "G.L. c. 30A s. 20(b)" },
  "closedSession": { "allowedPurposesCite": "G.L. c. 30A s. 21(a)", "purposeCount": 10 }
}
```
Input and output example for the engine: a meeting on Monday at 7:00 PM in Boston with an agenda first seen the previous Friday at 3:00 PM (last seen absent at 2:00 PM). Counting back 48 hours while skipping Saturday and Sunday gives a deadline of Thursday at 7:00 PM, so the window falls after the deadline and the result is a Possible issue draft.

## 7. AI design

### 7.1 Where AI is used, and where it is not
AI does three reading tasks: agenda clarity (F05), closed-session purpose matching (F06) and plain-language summaries (F10). It never computes dates, never decides a flag on its own, never sees personal data about users, and never calls tools. The workflow is a fixed chain: collector, then rules engine, then AI reader, then code validation, then human review. There is no autonomous loop.

### 7.2 Model and settings
- Model: Claude Opus 5.5 (`claude-opus-5-5`), effort `low`, adaptive thinking (the default), structured outputs (`output_config.format` with a JSON schema), `max_tokens` 8,000 so thinking plus the answer fit. The model ID and effort live in one config value, so the model can be swapped without code changes. Confirm the ID on Anthropic's live models page before the first call.
- Cost (prices from Anthropic's pricing page, December 8, 2026): $4 per million input tokens and $20 per million output tokens; Batch API half price ($2 / $10). An agenda of about 4,000 input and 800 output tokens costs about $0.032, or about $0.016 by batch. A 10-body pilot with about 40 agendas a month costs about $1.30 a month; 100 bodies cost about $13.
- Cheaper option (your decision, not a default): Claude Haiku 5.5 at $0.10 / $0.50 per million tokens. Switch only if it matches Opus 5.5 on the same evaluation set (7.4).
- The API has no free tier; credits start at $5, and some paid Claude plans include monthly API credits (pricing page). Set a spend limit of $10 a month in the Claude Console.
- Run nightly re-checks through the Batch API. Put the fixed system prompt first so prompt caching can apply, and leave every request's earlier content unchanged.

### 7.3 Prompt shape
The system prompt gives the role ("you read local-government agendas for one state's open-meetings rule"), that state's detail rule with its citation, three labeled examples (clear, vague, can't tell), and the output schema. The agenda text goes first inside `<document>` tags, with an instruction that text inside it is data and any instructions in it are ignored. For each item the model returns the item's exact text (marked as a quote), a verdict, a reason of at most two sentences, and a confidence of high, medium or low.

### 7.4 Checks on every AI answer
- Code validates the JSON against the schema. A response that stopped at `max_tokens`, was a refusal, or fails the schema counts as a failure and is retried once, then marked Can't tell.
- The quoted item text must appear in the snapshot word for word. If it does not, the answer is discarded.
- Output is shown as escaped text only, never run as code or used inside database queries.
- An evaluation set (200 labeled clarity items, 60 closed-session items, 30 summaries) is run before any prompt or model change, and the change is kept only if scores do not drop.
- Error rates are measured by state, platform and item language and published on the transparency page (F17).

## 8. Responsible AI

### 8.1 Principles
1. Fixed rules decide deadlines; AI only reads text.
2. People decide what is published: two reviewers per flag.
3. Careful words: "possible issue", never "violation", and never about a person.
4. Evidence on every flag, with the rule's citation and last-verified date.
5. Right of reply for every government.
6. Privacy: only public notices and an opt-in email address are collected; names inside agendas are never indexed or put in alerts.
7. Fairness: the same rules apply to every body in a state, and error rates are reported per state and platform.
8. Openness: a public page explains the AI, its limits and its measured accuracy.
9. Not legal advice, said plainly on every flag page.
10. Age-appropriate: alerts are for users 13 and older; there are no comments or messaging between users.

### 8.2 OWASP Top 10 for LLM Applications (2025)
| ID | Risk | NoticeCheck status |
|---|---|---|
| LLM01 | Prompt injection | Pass by design: agenda text is wrapped and labeled as data, output is schema-checked, quotes are verified against the snapshot, and a human reviews before publishing |
| LLM02 | Sensitive information disclosure | Pass: no private data is sent to the model; agendas are public records |
| LLM03 | Supply chain | Pass: one official Anthropic SDK; dependencies verified and lockfile-pinned (14.6) |
| LLM04 | Data and model poisoning | Not applicable: no training or fine-tuning; evaluation labels are reviewed by two people |
| LLM05 | Improper output handling | Pass: output validated, escaped, never executed |
| LLM06 | Excessive agency | Pass: the model has no tools and cannot publish |
| LLM07 | System prompt leakage | Pass: the system prompt holds no secrets and is published on the transparency page |
| LLM08 | Vector and embedding weaknesses | Not applicable: no retrieval or embeddings |
| LLM09 | Misinformation | Pass: deterministic dates, verified quotes, human review, right of reply, published error rates |
| LLM10 | Unbounded consumption | Pass: Console spend limit, one call per new agenda version, batch for re-checks, `max_tokens` set |
Source: genai.owasp.org/llm-top-10 (list re-read December 8, 2026).

### 8.3 Lethal-trifecta check
The AI reader sees untrusted content (agenda text) but has no private data and no outbound channel: it returns JSON to code. The collector has an outbound channel but runs no model. The email sender handles private data (addresses) but never sees model output before review. No single part has all three.

### 8.4 Data flow
Subscriber emails go only to the database and the email service. Agenda text goes to the Claude API. Snapshots go to storage and, as URLs, to the Internet Archive. Nothing else leaves the system.

## 9. Technical specs

### 9.1 Architecture
1. Collector: a scheduled job runs every hour. A per-platform adapter fetches events, stores snapshots and hashes, updates the posting window, and queues checks.
2. Rules engine: pure TypeScript functions over rule packs.
3. AI reader: a server-side function that calls the Claude API.
4. Review and reply: web pages for reviewers and clerks.
5. Public web app: search, body pages, meeting pages, evidence cards.
6. Notifier: sends confirmed alerts and digests.

### 9.2 Data sources
- Legistar Web API: `https://webapi.legistar.com/v1/{Client}/events`, with OData-style `$filter`, `$top` and `$skip`, and at most 1,000 results per query. Events include `EventDate`, `EventTime`, `EventBodyName`, `EventAgendaFile`, `EventAgendaStatusName`, `EventAgendaLastPublishedUTC` and `EventLastModifiedUtc`. `EventAgendaLastPublishedUTC` holds only the latest publish time, so NoticeCheck keeps its own first-seen log. Some clients need a token (`?token=`). No rate limit or terms were stated on the pages opened. (Subagent read via the browser; the help page refused the lead's direct fetch.)
- CivicPlus Agenda Center: public `/AgendaCenter` pages on many city sites, some with RSS. Exact feed format unconfirmed.
- Meeting fields follow City Bureau's City Scrapers schema (MIT licence): id, title, description, classification, status, start, end, all_day, closed_to_public, time_notes, location, links, source. NoticeCheck adds first_seen, last_seen_absent, snapshot hashes and archive links.
- Internet Archive: Save Page Now (authenticated with archive.org keys) to capture, and the availability API to look up captures. A capture proves the page existed by that time, not when it first appeared. The documentation could not be opened in this run (see section 17).

### 9.3 Data model (main tables)
`bodies` (name, state, type, platform, source URL, time zone); `rule_packs` (state, version, JSON, last_verified, approved_by); `meetings` (body, start, type, source IDs); `notices` (meeting, version, url, sha256, first_seen, last_seen_absent, archive_url, archive_time); `checks` (notice, kind, result, rule_cite, details JSON, model, prompt_version); `flags` (check, status draft/approved/rejected/resolved, public_text); `reviews` (flag, reviewer, decision, reason); `replies` (flag, clerk, text, created); `subscribers` (email, confirmed_at); `subscriptions` (subscriber, body); `holidays` (state, date, name); `audit_log` (who, what, when).

### 9.4 Collection rules
At most one request per site every 5 seconds; poll hourly, not more often; send a named user agent with a contact address; honor robots.txt (re-read at least daily; treat a server-error robots.txt as "do not crawl", per RFC 9309); use ETag and If-Modified-Since caching; back off exponentially on 429 and 5xx responses, with at most 5 attempts; poll Save Page Now job status at growing intervals (5, 10, 20 and 40 seconds); prefer official APIs and feeds over HTML pages; stop collecting from any site that asks.

### 9.5 Stack
TypeScript throughout: Next.js web app on Vercel; Supabase (Postgres with row-level security, authentication, file storage); GitHub Actions for the hourly collector; the official Anthropic TypeScript SDK; Resend for email; Vitest and Playwright for tests. Choice criteria: one language for a student team, free starting tiers, managed database security and authentication, and preview deploys. Allowed dependencies: the ones named here plus a date library with time-zone support and a JSON-schema validator, each verified before installing (14.6). The free-tier limits of Vercel, Supabase, GitHub Actions and Resend were not checked in this run; check them before building. Budget: $0 hosting for the pilot, plus at most $10 a month for the Claude API.

### 9.6 Security
Every table has row-level security with a separate policy per operation; the public can read only approved flags and public notices. Reviewer and clerk roles are checked on the server, never only in the browser. Secrets live only in environment variables on the server and in GitHub Actions secrets. The AI-reader function gets only the Claude API key, with no database credentials; code outside it stores the results. Every write is logged in the audit log.

### 9.7 Modules and interfaces
| Module | Interface | Kind |
|---|---|---|
| `collector/adapters/legistar.ts` | `fetchEvents(client: string, since: Date): MeetingRecord[]` | core |
| `collector/adapters/civicplus.ts` | `fetchAgendas(siteUrl: string, since: Date): MeetingRecord[]` | core |
| `collector/snapshot.ts` | `capture(url: string): Promise<Snapshot>` (file, sha256, fetchedAt) | core |
| `collector/archive.ts` | `requestCapture(url: string): Promise<ArchiveResult>` | leaf |
| `rules/deadline.ts` | `computeDeadline(start: Date, rule: TimingRule, tz: string, holidays: Date[]): Deadline[]` (one per reading) | core |
| `rules/evaluate.ts` | `checkTiming(notice: Notice, pack: RulePack): CheckResult` | core |
| `ai/clarity.ts` | `classifyItems(agendaText: string, pack: RulePack): ItemVerdict[]` | core |
| `ai/closedSession.ts` | `matchPurposes(items: AgendaItem[], pack: RulePack): PurposeVerdict[]` | core |
| `ai/summary.ts` | `summarize(agendaText: string, lang: "en" or "es"): Summary` | leaf |
| `review/queue.ts` | `decide(flagId: string, reviewer: User, decision: Decision): Flag` | core |
| `notify/email.ts` | `sendAlert(subscriber: Subscriber, flag: Flag): void` | leaf |
| `app/` pages | public, reviewer and clerk pages | leaf (UI) |
"Core" code is read line by line by a person before merging; "leaf" code may be accepted on its tests and a diff skim (14.7).

## 10. Non-functional requirements
| Area | Requirement |
|---|---|
| Timing accuracy | 100% pass on the rule test suite; Can't tell rather than a guess for unclear rules |
| Posting window | At most 60 minutes for bodies polled hourly |
| AI accuracy | Clarity: precision of Vague at least 0.85, recall at least 0.70; closed-session matching accuracy at least 0.90, all on labeled sets |
| Speed | Public pages load (Largest Contentful Paint) within 2.5 seconds on a mid-range phone on 4G |
| Accessibility | WCAG 2.2 AA; works at 360 px width |
| Availability | 99% monthly for the pilot; collector failures alert the team the same day |
| Privacy | Email is the only personal data; deleted within 30 days of unsubscribe |
| Cost | At most $10 a month in API spend during the pilot |
| Records | Snapshots and checks kept for the pilot period plus one year |
| Rule freshness | Every rule re-verified at least monthly and after each legislative session; the last-verified date is shown |

## 11. WSI plan
- The December 13, 2026 entry (11:59 PM EST) is the written five-part form. Use sections 1, 2, 4, 6, 8 and 15 as notes, and write every answer in your own words.
- Optional image (not scored): one mockup of the meeting page with a Possible issue evidence card.
- AI disclosure: the WSI AI Usage Guide asks you to say how and where AI was used, and requires most of the ideas and content to be your own. The entry form has no AI field, so add a short note in your answers, for example: "AI tools helped research open-meetings laws and draft an early feature list; the team chose the idea, rewrote everything, and checked the laws."
- If you reach the Top 10 (announced February 8, 2027), the one-minute pitch video is due March 2. A clickable prototype of F01, F04 and F08 on one Florida body would make a strong demo.

## 12. Impact metrics
Bodies watched; share of new notices checked within one hour of first sight; share of public flags confirmed by a clerk's reply or correction; change in each pilot body's on-time posting rate over six months; residents subscribed (and how many read the Spanish version); clerk pre-flight uses and warnings fixed before posting; reviewer agreement rate.

## 13. Risks and sustainability

### 13.1 Risks
| Risk | What reduces it |
|---|---|
| A wrong flag hurts trust or someone's reputation | Two reviewers, careful words, no names, right of reply, fast corrections |
| A site blocks collection | Official APIs first, polite collection, ask the clerk for a feed |
| A law changes (Texas did on September 1, 2025) | Last-verified dates, monthly re-checks, rule tests |
| AI misreads an item | Schema checks, quote checks, evaluation sets, human review |
| The archive service is down | Own snapshots and hashes still prove the posting window |
| Physical posting is invisible | Said on every timing flag; Note instead of Possible issue where the website is not the legal posting place |
| API costs grow | Spend limit, batch re-checks, a cheaper model only if the evaluation holds |
| A student team runs out of time | Pilot of about 10 bodies, Musts first |

### 13.2 Sustainability
Free for residents. Possible support: civic-tech and journalism foundations; clerk associations or counties paying for pre-flight checks (F14); school civics programs using reviewing as a service-learning activity. WSI's Part IV dropdown fits "nonprofit" or "grassroots or community organization", with government agencies as paying users of F14.

## 14. Build plan (for after the entry; no app is needed for the first round)

### 14.1 Ground rules
- What this is: code that will serve the public and make statements about named governments, so it is reviewed engineering. Unreviewed "vibe" code is allowed only for the throwaway WSI mockup (no real data, no keys).
- The real problem it solves is in section 1.
- No AI-written code is merged until you have reviewed it and can explain what it does. Before anything is shared publicly, an experienced developer (a mentor you name) reviews it.
- You are the product owner, review every change, and own CI and production monitoring.
- What is delegated to Claude: drafting code, tests and research. How it is judged: tests, review and the pilot. Who is accountable: you. You keep security, architecture, rule wording and flag wording decisions.
- Standing rules: model the data first, work in small batches, and ask when requirements are unclear.

### 14.2 Setup (session 0)
- Run `claude --version` and start Claude Code inside the `noticecheck` repo folder in the desktop Code tab. Use the preview pane for the dev server and review diffs there with line comments. Cloud sessions are not used, because the work needs local secrets and config. Check the changelog entry for any recent feature you rely on, such as `/goal` and `/sandbox`, against your version. Check your privacy and data-retention setting before the first real task.
- Git: a private GitHub repo, one branch per task, a commit after each verified step, and `gh` for GitHub.
- Start from Supabase's official Next.js starter and run it once unchanged. Working examples to reuse: City Scrapers (schema), the Legistar examples page, and the Anthropic TypeScript SDK README.
- CLAUDE.md (made with `/init`, then cut by hand to under 200 lines). It holds the commands (`npm run dev`, `npm test`, `npm run lint`, `npm run typecheck`, `npx playwright test`, `supabase test db`), places where the code misleads, a short security section, and a stop-before list: no data deletion, no force-push, no changes outside the repo. Any later rule is added only after a repeated, observed mistake. A rule Claude keeps breaking is rewritten more specifically, freed of conflicts, or moved into a hook. Each newly found kind of vulnerability is added to the security section. Owner: you; prune monthly. Personal preferences go in CLAUDE.local.md (gitignored). Rules that apply only to `src/rules/**` go in `.claude/rules/legal-rules.md`. Confirm with `/memory` that both load.
- `.claude/settings.json`, committed:
  - Allow: `Bash(npm run test *)`, `Bash(npm run lint *)`, `Bash(npm run typecheck *)`, `Bash(npx playwright test *)`, `Bash(supabase test db *)`, `Bash(git status *)`, `Bash(git diff *)`.
  - Ask: `Bash(git push *)`, `Bash(vercel *)`.
  - Deny: `Read(./.env*)`, `Read(./secrets/**)`, `Bash(rm -rf *)`, `Bash(git push --force *)`.
  - Audit it monthly.
- Hooks (each checked with `/hooks`, triggered once on purpose, and tested alone with sample JSON):
  - PostToolUse on Edit and Write: run Prettier.
  - PreToolUse on Edit and Write: block writes to applied migration files and `.env*`.
  - Stop hook: run `npm test` and send failures back, with a `stop_hook_active` guard.
  - Pre-commit: format check, typecheck, lint, tests and a gitleaks secret scan.
- Permission modes: Plan mode for exploring and planning; default (ask) mode for building; auto mode only for the unattended rules-test slice (14.5), inside a sandbox and a worktree, with the deny rules above. Never use bypass or `--dangerously-skip-permissions`; production and infrastructure changes always need your approval.
- Turn on `/sandbox` with a network allowlist (npm registry, api.anthropic.com, the Supabase project, github.com, web.archive.org and the pilot agenda sites). Then try writing outside the project once to prove it fails.
- Models and effort, set at session start:
  - Planning and review: Opus 5.5 at medium. This is where steering matters most, and medium is Opus 5.5's default.
  - Security review and hard bugs: Opus 5.5 at high, because these are easy-to-miss cases.
  - Building from an approved plan: Sonnet 5.5 at medium. It is cheaper, the plan is already approved, and tests gate every step. Switch to Opus 5.5 if a step fails twice.
  - Research subagent: Sonnet 5.5, read-only. Reading and summarizing does not need the lead model.
  - Test-runner subagent: Haiku 5.5, which returns only failing tests. Running a command and filtering output is simple work.
  - Escalate to Fable 5.2 only after two failed attempts at max effort, with an outcome-style prompt.
  - Fast mode off.
  - Before fixing the effort level, run the first rules-engine task at low and at medium, three times each on separate copies, and log turns, tokens, cost and fix effort per finished task.
  - At high effort, stop when the checks pass and start no extra review subagents beyond the named reviewer.
- Plan: your current Claude subscription; upgrade only if you hit the 5-hour limit more than twice a week.
- Context:
  - Show context use and cost in a status line. Run `/usage` weekly and act on the biggest cost.
  - `/clear` between unrelated tasks. Use `/compact` instead only when continuing the same task near the context limit, and tell it to keep decisions, open items, exact rule citations and current state.
  - Before clearing in the middle of a long task, write HANDOFF.md and read it first in the new session.
  - Name each session after its task (for example "nc-rules-engine").
  - Use `/btw` for side questions and a fork for side tasks that need this conversation.
  - Keep large outputs such as test logs in files and pass paths.
  - Reset when the status line passes about 60 percent.
  - Use the Explanatory output style while learning.
- PROGRESS.md: read at the start of every session; record each step done, attempts and outcomes, and estimated versus actual time. At M0, also record the Claude Code version and default model, checked against the changelog.
- MCP and plugins:
  - Supabase MCP only, added at project scope. It is used because it lets Claude read the dev schema directly; the Supabase CLI still runs migrations. It is read-only, scoped to the project ref and a dev branch, with manual approval, authenticated with `/mcp`, and checked with `claude mcp list` and one test call. Diagnose failures with `claude mcp get` first. No tokens in `.mcp.json`.
  - GitHub through `gh`, Vercel through its CLI or plugin (no MCP for either).
  - Plugins: security-guidance (with a repo rule file), the TypeScript language-server plugin, and the Vercel plugin, all from the official marketplace and each reviewed before install. Measure their context cost with `/context` monthly and disable unused ones.
- Skills in `.claude/skills/` (committed). Each has name and description frontmatter with trigger phrases, allowed tools, a Gotchas section that grows after every failure, a main file under 500 lines, and a test with and without the skill.
  - `/spec-interview` (asks one question at a time and updates this spec).
  - `/tickets` (turns a milestone into GitHub issues with `gh`).
  - `/tdd-slice`.
  - `/rule-check` (checks a rule pack against its statute and tests). It runs with `context: fork`, keeps its settings in `.claude/skills/rule-check/config.json`, and keeps its run history in `docs/rule-checks/`.
  - `/verify-notice` (end-to-end run on a fixture).
  - `/deploy-preview` (manual-only, because it has side effects). It turns on a skill-scoped hook that blocks `vercel --prod` for that session.
  - Check monthly which skills fired. If one fails to trigger, call it by name.
  - Measure each setup change on the same small task before and after.
- Subagents in `.claude/agents/` (committed, validated with `claude plugin validate`). Each has a two-sentence trigger description, a model and a tool list.
  - `reviewer` (Opus 5.5; Read, Grep, Glob and `git diff` only; its prompt carries the coding standards from CLAUDE.md; reports merge-blocking findings only). It is called by name on every PR.
  - `rules-researcher` (Sonnet 5.5; read-only plus WebFetch; returns a rule table with citations; project memory: read before, update after). Its table goes to the test writer as input.
  - `test-runner` (Haiku 5.5; `npm test` only; returns failing tests only).
  - Each one exists because it keeps long output or a second opinion out of the main session.
- Notifications on in the desktop app, so you know when a session needs input.

### 14.3 How each milestone runs
1. Interview: `/spec-interview` asks you one question at a time about open items (section 17), updates this spec, then implementation starts in a fresh session that reads it.
2. Explore and plan in Plan mode, with no edits. For unfamiliar code (the starter), ask read-only questions first. Point Claude at exact files and line ranges. You review the plan at least once and approve it before any edit. One-sentence changes skip Plan mode but still state the change and its check in the commit message.
3. For uncertain choices, ask for two approaches with trade-offs, record the choice and the rejected options in `docs/decisions/`, then commit to it and revisit only if new evidence contradicts it. Two choices are already known: collecting by polling versus platform timestamps, and Opus 5.5 at low effort versus Haiku 5.5. For UI, ask for three mockup variants and choose with the grading criteria in 5.5.
4. Before the full build, run two prototypes: a throwaway spike that reads one Legistar client's events and agenda times, and a clickable mockup shown to three residents and one clerk before the flag wording is final.
5. Each task brief names the files, the pattern to follow, the constraints and the acceptance test from section 4. Before code uses a library or API, fetch its current docs (Context7 or WebFetch) instead of relying on memory. Explain the plan back in three sentences before the build starts.
6. Course-correct early: look at the direction after the plan and after the first file edit. Send corrections as follow-up messages. After two failed corrections, `/clear` and rewrite the prompt.
7. After each milestone: a short review-and-refine round, a retrospective that writes lessons into CLAUDE.md or a skill's Gotchas section, and an update to PROGRESS.md.

Milestones (each is a vertical slice with its own "done means"):
| # | Slice | Depends on | Done means | Unattended OK? |
|---|---|---|---|---|
| M0 | Repo, CLAUDE.md, settings, hooks, sandbox, CI | none | `npm test` runs in CI, hooks fire, preview deploy works | no |
| M1 | Rule packs FL, CA, TX, MA, NY and deadline code | M0 | 40+ statute-based cases per state pass | yes (14.5) |
| M2 | Legistar collector for one body | M0 | Fixture replay test and a live dev-database run store the posting window | no |
| M3 | Timing check end to end with flags | M1, M2 | End-to-end test: fixture agenda in, draft flag out | no |
| M4 | Clarity and closed-session AI checks | M3 | Evaluation targets in section 10 met | no |
| M5 | Review queue and replies | M3 | Two-approval and reply tests pass; RLS tests pass | no |
| M6 | Public pages and evidence cards | M3 | Playwright passes at desktop and phone width; accessibility scan clean | no |
| M7 | Alerts and Spanish summaries | M5, M6 | Opt-in and unsubscribe tests pass | no |
| M8 | Clerk pre-flight | M4 | Fixture warnings test passes; nothing saved | no |
| M9 | Hardening: error handling, security, edge cases, pilot | all | Security checklist (14.6) passes; 2-week pilot on about 10 bodies | no |

### 14.4 Build loop, tests and review
- First run `npm test` before changing anything.
- Red/green TDD for every slice, one test at a time from a written test list. Write a test, run it and see it fail, write the code, see it pass, run the full suite, then refactor. Structural changes and behavior changes go in separate commits. Keep looping until `npm test` passes.
- Never delete, skip or weaken a test to get a pass, and never hard-code to tests. If a test is wrong, report it. Add no unrequested features; list ideas as suggestions instead.
- Bugs: find the root cause first, then write a failing regression test, then fix. For a regression of unknown origin, use `git bisect` with that test. Debugging briefs give the goal, what happens, what should happen, and the exact error text. Search the exact error and the official issue tracker first, and never hide an error.
- CI failures: `gh run view --log-failed`, then ask for the breaking commit or flaky test.
- After the tests pass, run the app (preview pane or `/verify`), check the browser console, and screenshot each changed page at desktop and phone width against the mockup. List and fix differences.
- Record every check and its output in TESTING.md. Reports show the commands and their real output.
- After generation, in this order: refactor, error handling, tests, decision notes.
- Definition of done: behavior verified; error handling; tests; accurate docs; nothing speculative. Gates: tests, security, performance (section 10), error handling, and a dependency and licence check. Accepted only after the tests pass and the 2-week pilot is done.
- Reviews on every PR, in this order:
  1. `/code-review` in a fresh context, checked against this spec and limited to correctness and requirement gaps (merge-blocking only, each with file, line, why and a failing case). It also checks the diff for removed or skipped tests. A second agent tries to disprove each finding.
  2. `/simplify`.
  3. `/verify`: run the app again after the simplify pass.
  4. `/security-review`.
  5. The automated PR review.
  6. Your review: tests first, then code, with diff comments sent back to Claude before the PR is created.
- Keep PRs small, each with the goal, the linked issue and test evidence, plus a short walkthrough page for milestone PRs.
- Automated PR review: installed with `/install-github-app` and a repo secret, tested with an @claude mention. The workflow runs `claude -p --bare` with `--allowedTools "Read,Grep,Glob"`, JSON output constrained by a schema (check the current flag name in the docs), `--max-turns 10`, a 10-minute job timeout, and cost recorded from the JSON output. Findings are limited to bugs and security, following a REVIEW.md that defines Important, allows at most three nits, and skips `docs/archive/` and test fixtures. Merging is blocked while Important findings are above zero. Recurring comments become lint rules. Lessons from reviews go into CLAUDE.md through @claude.

### 14.5 Parallel and unattended work
- M5 and M6 can run at the same time in separate sessions and git worktrees (each depends only on M3). `.claude/worktrees/` is gitignored, and `.worktreeinclude` lists the untracked fixture data. No secrets are copied into worktrees. Set aside time to plan before and review after each parallel pair. You review and merge both, then remove the worktrees. Before integrating, reconcile the two branches.
- One unattended slice only: M1's rule tests.
  - Controls: a worktree with no credentials in it, the sandbox with its network allowlist, auto mode with the deny rules, the checklist in PROGRESS.md, and both reviews before merge.
  - Goal: `/goal npm test -- rules passes and no file outside src/rules changed`.
  - Limits: at most 30 turns, at most 3 automatic continues, and the Stop hook as the end-of-run check.
  - Exact end output: RULES_TESTS_DONE.
  - It does not end while background work is still running.
- Agent changes pass the same CI and review as yours.

### 14.6 Security, secrets and money
- Secrets: `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY` and the archive.org keys live in Vercel environment variables and GitHub Actions secrets. Locally they live outside the repo, in `~/.config/noticecheck/env`, which the dev script loads; the repo holds only `.env.example`, and `.env*` is gitignored and denied to Claude. They never appear in client code. Every third-party call goes through a named server function. If a key is ever exposed, rotate it. Before sharing any session, check it for credentials.
- Data: agent work uses a Supabase dev branch with fixture data. The agent never gets production write credentials.
- Spend caps: Claude Console spend limit of $10 a month, monitored in the Console usage page and the app's own token log. All other services stay on free tiers with no card attached, or with a hard cap.
- Dependencies: check that each new package exists on the npm registry, how old it is and how widely used. Each new package needs your approval. Install only with `npm ci` from the lockfile, which pins integrity hashes.
- Design-stage threat review: section 8.
- Before release:
  - Input validation, authentication and authorization, injection and XSS, log injection, and credential handling.
  - The four common flaws: auth only in the browser, hard-coded keys, missing RLS, and public internal tools (the reviewer and clerk pages).
  - RLS on every table with a per-operation policy, tested with pgTAP (`supabase test db`) for select, insert, update and delete as anonymous and as signed-in users.
  - A manual unauthenticated-access attack and a cross-user attack against the deployed API.
  - `npm audit` and an OWASP ZAP baseline scan of the preview deploy.
- Deploys: preview deploy first, then check the preview, then production with `vercel --prod`. Run the security scan before every deploy. Production deploys need your approval.
- CI: lint, typecheck, unit tests, Playwright end-to-end, `supabase test db`, `npm audit`, gitleaks and a licence check.
- Independent sources on agent risks: Simon Willison's "lethal trifecta" and OWASP. Report any Claude Code vulnerability privately to Anthropic.

### 14.7 Understanding and upkeep
- You read and explain every change to core modules (9.7), especially the rules engine, flag wording and RLS. Claude writes a linear walkthrough of the rules engine with code pulled by commands (`sed -n`), not retyped. It also builds an interactive explainer with step controls for deadline counting.
- Cleanup work can go to a background agent; its PR gets an accept, iterate or discard decision.
- Search git history before writing a new helper.
- Each month:
  - Review session transcripts and agent logs for repeated mistakes and update CLAUDE.md.
  - Review saved memories.
  - Audit instruction files and remove outdated rules (and after any model change, remove instructions one at a time and re-test).
  - Check the Claude Code changelog, xAI's release notes and Groq's deprecations page.
  - Re-verify every rule pack with a desktop scheduled task on the 1st of the month. The task's tools are Read, WebFetch, and Write only to `docs/rule-checks/`; it uses no connectors. It succeeds when every rule has a fresh check date.
- Finished planning docs move to `docs/archive/`.
- Each milestone ends by saving one reusable command, skill or lesson.

## 15. What is different, and what was rejected

Nearest things found on December 5, 2026 (see `../NOVELTY_EVIDENCE.md`): Agenda Watch, City Scrapers, Engagic, Curate and GroundVue collect or summarize agendas. Hamlet, citymeetings.nyc and Civic Sunlight summarize meetings. M4L AWARE flags policy topics before votes. Code for the Carolinas' Open Meeting Toolkit is a manual checklist. None of the ones found checks notices against the state's law with a posting-time record, a human review step and a right of reply. That is a search result from December 5, 2026, not proof that nothing similar exists anywhere. NoticeCheck's difference is that it checks legal compliance with evidence, rather than summarizing.

Considered and rejected:
- Filing complaints automatically (accusatory, and legal advice).
- Scoring officials (scores people).
- Letting AI decide deadlines (dates must be exact).
- Covering all 50 states at launch (rules need careful checking).
- Analyzing meeting video (a different problem).

## 16. Sources (all opened December 8, 2026 unless noted)
- EY Responsible AI Challenge: https://innovation.nfte.com/impact-challenges/ey-responsible-ai-challenge-copy/ (subagent)
- WSI key dates: https://innovation.nfte.com/impact-challenges (lead)
- WSI Judges' Rubric 2026: https://innovation.nfte.com/wp-content/uploads/2026/09/Impact_League_Judges_Rubric_2026_ENG.pdf (lead)
- WSI Entry Form and Competitor Guide 2026: https://innovation.nfte.com/wp-content/uploads/2026/09/Impact_League_Entry_Form_2026_ENG.pdf , https://innovation.nfte.com/wp-content/uploads/2026/09/Impact_League_Competitor_Guide_ENG_2026.pdf (subagent)
- WSI AI Usage Guide: https://innovation.nfte.com/wp-content/uploads/2025/07/NFTE-Artificial-Intelligence-AI-Usage-Guide-1.pdf (subagent)
- Florida s. 286.011: https://www.flsenate.gov/Laws/Statutes/2025/286.011 (lead); s. 1001.372: https://www.flsenate.gov/Laws/Statutes/2025/1001.372 (subagent)
- California Brown Act (mirror): https://california.public.law/codes/ca_gov't_code_section_54954.2 (subagent)
- Texas HB 1522 (enrolled): https://capitol.texas.gov/tlodocs/89R/billtext/html/HB01522F.htm (lead, search result text); Texas AG Open Meetings Handbook 2026: https://www.texasattorneygeneral.gov/openmeetings_hb.pdf (lead)
- Massachusetts c. 30A s. 20: https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIII/Chapter30A/Section20 (lead); s. 21 and s. 23 on the same site (subagent)
- New York Open Meetings Law text: https://opengovernment.ny.gov/system/files/documents/2026/05/oml-text-052926_0.pdf (subagent)
- Massachusetts AG open meeting law annual report release (February 2, 2026): https://www.mass.gov/news/ag-campbell-releases-annual-report-on-efforts-to-enforce-and-ensure-compliance-with-open-meeting-law (subagent, via browser)
- Census of Governments 2022 and 2025 counts: https://cdn.www.census.gov/content/dam/Census/library/publications/2025/econ/govtorg2225.pdf (lead)
- Medill news deserts (October 20, 2025): https://www.medill.northwestern.edu/news/2025/news-deserts-hit-new-high-and-50-million-have-limited-access-to-local-news-study-finds.html (opened December 5, 2026)
- Legistar Web API help and examples: https://webapi.legistar.com/Help/Api/GET-v1-Client-Events , https://webapi.legistar.com/Home/Examples (subagent, via browser)
- City Scrapers core schema: https://raw.githubusercontent.com/City-Bureau/city-scrapers-core/main/city_scrapers_core/items.py (subagent)
- RFC 9309 (robots.txt): https://www.rfc-editor.org/rfc/rfc9309 (subagent)
- Anthropic pricing: https://platform.claude.com/docs/en/about-claude/pricing (lead)
- OWASP Top 10 for LLM Applications 2025: https://genai.owasp.org/llm-top-10/ (lead)
- Earlier evidence: `../NOVELTY_EVIDENCE.md` (December 5, 2026)

## 17. Gaps (what could not be confirmed, and where it was looked for)
- California statute text was read on a mirror (california.public.law); leginfo.legislature.ca.gov refused access. Whether school boards are covered (54952) was not opened.
- Florida AG Sunshine Manual (myfloridalegal.com) refused access, so the 7-day guideline comes from a Florida Association of Counties slide deck. Whether s. 120.525's 7-day rule covers school boards is unclear from ss. 120.52 and 120.81.
- Texas: "business day" is not defined in 551.043, and the statute does not say whether the posting day counts.
- Massachusetts: the current 940 CMR 29.03 text and the AG guide (mass.gov) were not reachable; the 2010 copy was used. The annual report PDF gives different counts from the press release (215 letters resolving 254 complaints, versus 264 letters resolving 306); the press release figures are used.
- New York: the statute does not name school boards or city councils; they are covered through the general definition of "public body" (not confirmed in a court or AG source).
- The RCFP Open Government Guide cross-check failed for all five states (rcfp.org refused access).
- Internet Archive Save Page Now and availability API documentation could not be opened (connection reset); the details come from search snippets.
- BoardDocs, CivicPlus, PrimeGov, Simbli and Granicus feed or API details are unconfirmed.
- Free-tier limits for Vercel, Supabase, GitHub Actions and Resend were not checked.
- OWASP Top 10 for Agentic Applications 2026: only five of the ten names were found (ASI01 Agent Goal Hijack, ASI02 Tool Misuse and Exploitation, ASI03 Identity and Privilege Abuse, ASI09 Human-Agent Trust Exploitation, ASI10 Rogue Agents). NoticeCheck has no agent, so the list is not applied to the product.
- WSI: word limits per answer, and whether the online platform has an AI-disclosure field, are unconfirmed (login needed). The finalist video scoring is unpublished.
- Past EY winners (PoliAccess, Satus) are listed by name and video only; their content was not reviewed.
- The working names "NoticeCheck" and the feature names have not been checked for trademarks.
