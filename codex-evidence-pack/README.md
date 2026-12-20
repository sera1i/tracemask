# TraceMask · Codex evidence index

Solo GeeksforGeeks × OpenAI Build with Codex challenge. Workshop 19 Dec 2026. Target submission 16 Jan 2027, estimated deadline 19 Jan 2027 per kickoff brief. Stages 1 and 2 cover the [domain contract](../docs/01-understand.md) and [technical plan](../docs/02-plan.md).

| Judging area | Points | Where to look |
| --- | ---: | --- |
| Lifecycle coverage and depth | 30 | [Stage log](stage-log.md), decisions and checks across eight stages |
| Codex capability use and fit | 25 | [Session records](model-discipline-log.md), planned PR reviews, skill and workflow runs |
| Model and reasoning discipline | 20 | [Model log](model-discipline-log.md), including rationale and unavailable metrics, and [benchmark results](benchmarks.md) |
| Working result and craft | 15 | [Acceptance criteria](../docs/01-understand.md), later test results, public repo, CLI and live demo |
| Problem and originality | 10 | [Problem, reversible masking and presets](../docs/01-understand.md) |

## Single upload

After each chat, append a dated request and response record, decisions, capabilities, verification, limitations and artifact references. Pair it with a model row. Keep summaries labeled and exclude sensitive material. Capture feature-branch PRs with @codex review, the repository skill under `.agents/skills/`, CI self-scan and scheduled regression/fuzz runs when actually used.

At submission, assemble this index, chronological chat records, model table and selected supporting excerpts into one self-contained `CODEX_EVIDENCE_PACK.md`. Replace relative links with internal anchors or public commit permalinks. Include the live zero-login Vercel URL and tested CLI setup. Review for secrets, check links and measure final bytes. Upload one file only, at most 10,000,000 bytes. If PDF is preferred, render the same content, check tables and pagination, then upload only the verified PDF.
