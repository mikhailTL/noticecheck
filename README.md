# NoticeCheck

NoticeCheck compares when public meeting notices were posted online with each state's
open-meetings notice rules (FL, CA, TX, MA, NY), and drafts careful, human-reviewed flags.
It is not legal advice. Results use four words only: Meets the rule, Note, Possible issue,
Can't tell.

**Status:** working local demo with made-up data. See [docs/BUILD_STATUS.md](docs/BUILD_STATUS.md)
for what is built and the known gaps, and [docs/spec/NOTICECHECK_SPEC.md](docs/spec/NOTICECHECK_SPEC.md)
for the full spec.

## Run it

```bash
npm install
npm test          # 950 tests
npx next build && npx next start -p 3100
```

Then open http://localhost:3100. No accounts or API keys are needed; without
`ANTHROPIC_API_KEY` the AI reader returns "Can't tell" instead of guessing.
