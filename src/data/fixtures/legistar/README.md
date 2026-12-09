# Legistar fixtures (synthetic)

Every `synthetic-*.json` file in this folder is **synthetic**: hand-written test
data, not captured from any real Legistar client. The records are modeled on the
field names documented for the Legistar Web API `/v1/{Client}/events` endpoint
(EventId, EventBodyName, EventDate, EventTime, EventAgendaFile,
EventAgendaStatusName, EventAgendaLastPublishedUTC, EventLastModifiedUtc,
EventLocation, EventInSiteURL, EventComment). Client names, URLs, bodies and
addresses are invented (`example*` hosts).

| File | Purpose |
|---|---|
| synthetic-normal-page.json | One short page, America/New_York, events on both sides of the 2026-03-08 DST start |
| synthetic-paged-page1.json / synthetic-paged-page2.json | Two pages at `$top=2`, America/Chicago, across the 2026-11-01 DST end |
| synthetic-no-agenda.json | Event with no agenda published yet, plus one with an unparseable time ("TBD") |
| synthetic-special-meeting.json | Special/emergency meetings by phrase in body name or EventComment, plus false-positive body names ("Special Events Committee", "Emergency Management Advisory Board") that must stay regular |
| synthetic-malformed.json | Malformed page (missing EventId, numeric EventDate) that must be rejected |

Used by `tests/collector/legistar.test.ts` with a fake fetch; tests never hit the network.
