# TraceMask · Codex evidence index

Solo GeeksforGeeks × OpenAI Build with Codex challenge. Workshop 19 Dec 2026. Stages 1 and 2 cover the [domain contract](../docs/01-understand.md) and [technical plan](../docs/02-plan.md).

| Judging area | Points | Where to look |
| --- | ---: | --- |
| Lifecycle coverage and depth | 30 | [Stage log](stage-log.md), decisions and checks through the workbench redesign |
| Codex capability use and fit | 25 | [Session records](model-discipline-log.md), PR reviews, [manual checklist](../.agents/skills/audit-sanitizer/SKILL.md) and [workflows](../.github/workflows/) |
| Model and reasoning discipline | 20 | [Model log](model-discipline-log.md), including rationale and unavailable metrics, and [benchmark results](benchmarks.md) |
| Working result and craft | 15 | [Acceptance criteria](../docs/01-understand.md), [CLI quickstart](../README.md) and [live demo](https://tracemask.vercel.app) |
| Problem and originality | 10 | [Problem, reversible masking and presets](../docs/01-understand.md) |

## What to inspect

- **B1** started at `9a739da`. Both `bench/core-light` (`c146bcf`) and `feat/core-engine` (`839aebc`) reached 297/297. Low used 35.4% fewer total tokens. The selected high arm continued through review before PR #1 merged.
- **B2** used a separate `bench/audit-target` snapshot (`1d5a218`) from `8442fdd`. Both arms found 8/8 seeded cases. High found 17 total and low found 13. PR #5 started from clean `8442fdd` and merged nine unseeded fixes with regressions.
- **Production** through [PRs #1–#10](#merge-and-workflow-record) at `0bd80bf` features **Live Secret Interceptor**. In this interactive, dependency-free `<canvas>` scene, a shield intercepts theft attempts and the thief catches only masked decoys. Reduced motion starts the scene still, with **Play** available to override it. Dark/Light mode stays in memory with no browser storage writes. See the [strict CSP and playback checks](stage-log.md#production-after-pr-10).
- **PR #7 history** at `1913e0a` includes the [verified response headers](stage-log.md#production-headers) and the [3D Vault Workbench](stage-log.md#9-modern-workbench-ui).
- **Local verification** passed 355/355 tests across 9 files. `scan:self` checked 51 tracked files with no unexpected findings.

## Merge and workflow record

Local Git supplies the first parent (base), second parent (reviewed head) and merge. Workflow results come from the recorded GitHub checks and supplied receipts. No run IDs were supplied for PRs #1–#3.

| PR | Base | Head | Merge |
| --- | --- | --- | --- |
| [#1 Core](https://github.com/sera1i/tracemask/pull/1) | `7266e8f` | `4ad6ba5` | `d2c06a9` |
| [#2 CLI](https://github.com/sera1i/tracemask/pull/2) | `d2c06a9` | `3f60a0b` | `79d7443` |
| [#3 Workbench](https://github.com/sera1i/tracemask/pull/3) | `79d7443` | `a979550` | `99a4936` |
| [#4 Automation](https://github.com/sera1i/tracemask/pull/4) | `99a4936` | `e17e852` | `8442fdd` |
| [#5 Audit hardening](https://github.com/sera1i/tracemask/pull/5) | `8442fdd` | `60f3082` | `185a8c7` |
| [#6 Documentation and CSP](https://github.com/sera1i/tracemask/pull/6) | `185a8c7` | `aa8e84b` | `eb21bb0` |
| [#7 3D Vault Workbench](https://github.com/sera1i/tracemask/pull/7) | `eb21bb0` | `f61070a` | `1913e0a` |
| [#8 Evidence cleanup](https://github.com/sera1i/tracemask/pull/8) | `1913e0a` | `978c095` | `3e9fafc` |
| [#9 Live Secret Interceptor](https://github.com/sera1i/tracemask/pull/9) | `3e9fafc` | `d14c981` | `0d23dd8` |
| [#10 Reduced-motion playback](https://github.com/sera1i/tracemask/pull/10) | `0d23dd8` | `7f70c07` | `0bd80bf` |

- PR #4 follow-up passed CI [50661992440](https://github.com/sera1i/tracemask/actions/runs/50661992440) and Scheduled Fuzz [50662552398](https://github.com/sera1i/tracemask/actions/runs/50662552398).
- PR #5 passed CI at `4fb2e19` [50667640151](https://github.com/sera1i/tracemask/actions/runs/50667640151), `8978c73` [50668591940](https://github.com/sera1i/tracemask/actions/runs/50668591940), `57366a5` [50673954079](https://github.com/sera1i/tracemask/actions/runs/50673954079) and `60f3082` [50726552098](https://github.com/sera1i/tracemask/actions/runs/50726552098).
- PR #6 passed [CI 50731467244](https://github.com/sera1i/tracemask/actions/runs/50731467244).
- PR #7 passed [CI 50736816221](https://github.com/sera1i/tracemask/actions/runs/50736816221).
- PR #8 passed [CI 50744274285](https://github.com/sera1i/tracemask/actions/runs/50744274285).
- PR #9 passed [CI 51025541668](https://github.com/sera1i/tracemask/actions/runs/51025541668).
- PR #10 passed [CI 51034048376](https://github.com/sera1i/tracemask/actions/runs/51034048376).
