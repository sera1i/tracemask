# Benchmark #1 · Core engine implementation

## Methodology

Two fresh sessions ran the identical implementation prompt verbatim against locked baseline `9a739da`. Of 297 tests, one smoke test passed and 40 contract plus 256 property tests were Red against the stubs. The PRNG seed was `20261220`.

Git confirms both commits share that parent and only changed core files. Session metrics and check results come from the user's verified records. Durations were unavailable.

| Measure | Arm A | Arm B (selected) |
| --- | --- | --- |
| Branch and commit | `bench/core-light` (`c146bcf`) | `feat/core-engine` (`839aebc`) |
| Model and effort | `gpt-6.3-astra` / `low` | `gpt-6.3-astra` / `high` |
| Session ID | `01a293d5-6243-7910-be01-675f650f955d` | `01a293e5-e657-7d92-bdf8-7f3bdb0e4eea` |
| Total tokens | 43,177 | 66,881 |
| Input (+ cached) | 35,076 (+ 587,594 cached) | 52,385 (+ 1,137,158 cached) |
| Output (reasoning) | 8,101 (135) | 14,496 (1,360) |
| Diff | 5 files changed, +702 / -15 | 9 files changed, +856 / -19 |
| Files in `src/core/` | `candidates.ts`, `index.ts`, `detect.ts`, `formats.ts`, `source.ts` | `candidates.ts`, `index.ts`, `detectors.ts`, `har.ts`, `json.ts`, `restore.ts`, `sanitize.ts`, `source.ts`, `text.ts` |
| Typecheck | PASS | PASS |
| Lint | PASS | PASS |
| Initial run | 295/297 | 295/297 |
| Fix cycles | 1 (IPv4/IPv6 placeholder recognition) | 1 (IPv4/IPv6 placeholder recognition) |
| Final run | 297/297 | 297/297 |
| Smoke / contract / property | 1/1 · 40/40 · 256/256 | 1/1 · 40/40 · 256/256 |

## Takeaway

With the locked TDD suite, both arms passed 297/297 after one fix cycle. Low used about 35% fewer total tokens and roughly one tenth as many reasoning tokens. Arm B stayed on `feat/core-engine` for its more modular nine-file design. It separates detectors, HAR, JSON, restore, sanitize, source and text handling.

One run per arm with a fixed suite leaves open how well each effort level finds defects beyond the supplied cases.

# Benchmark #2 · Blind static audit

Both arms reviewed a history-free, test-free export of [bench/audit-target](https://github.com/sera1i/tracemask/commit/1d5a218) at `1d5a218`, a separate child of main `8442fdd`. Neither arm executed code. The reports were compared with ground truth after review. Only unseeded findings were considered for the production branch.

## Results

| Measure | Arm A | Arm B |
| --- | --- | --- |
| Model and effort | `gpt-6.3-astra low` | `gpt-6.3-astra high` |
| Session | `01a294c3-0b5b-7ab3-b10e-2c680e1aec04` | `01a294c9-1db3-7e23-84de-aa5c16234622` |
| Seeded recall | 8/8 (100%) | 8/8 (100%) |
| Unseeded | 5 | 9 |
| Confirmed total | 13 | 17 |
| Total tokens | 46,473 | 56,318 |
| Input (+ cached) | 43,295 (+ 107,402 cached) | 49,743 (+ 255,877 cached) |
| Output (reasoning) | 3,178 (93) | 6,575 (2,690) |

## From review to main

Four shared unseeded findings plus one unique to low and five unique to high give ten distinct cases. Low confirmed 8 + 4 + 1 = 13 and high confirmed 8 + 4 + 5 = 17. Nine [regressions](../tests/bench2-audit-regressions.test.ts) failed on clean `8442fdd` before hardening. PR #5 merged those fixes and subsequent review changes at `185a8c7`. One IPv6 representation change remains deferred because it conflicts with the locked contract.

## Comparison

Low used 35.4% fewer total tokens in B1 relative to high. In B2, high used 21.2% more total tokens relative to low and 28.9 times the reasoning tokens. Seeded recall tied. Each comparison covers one run per arm. Usage comes from supplied records. Audit durations and an independent clean-control score were unavailable.

## Merge and workflow record

Local Git supplies the first parent (base), second parent (reviewed head) and merge. Workflow results come from the recorded GitHub checks and supplied receipts. No run IDs were supplied for PRs #1–#3.

| PR | Base | Head | Merge |
| --- | --- | --- | --- |
| [#1 Core](https://github.com/sera1i/tracemask/pull/1) | `7266e8f` | `4ad6ba5` | `d2c06a9` |
| [#2 CLI](https://github.com/sera1i/tracemask/pull/2) | `d2c06a9` | `3f60a0b` | `79d7443` |
| [#3 Workbench](https://github.com/sera1i/tracemask/pull/3) | `79d7443` | `a979550` | `99a4936` |
| [#4 Automation](https://github.com/sera1i/tracemask/pull/4) | `99a4936` | `e17e852` | `8442fdd` |
| [#5 Audit hardening](https://github.com/sera1i/tracemask/pull/5) | `8442fdd` | `60f3082` | `185a8c7` |

- PR #4 follow-up passed CI [50661992440](https://github.com/sera1i/tracemask/actions/runs/50661992440) and Scheduled Fuzz [50662552398](https://github.com/sera1i/tracemask/actions/runs/50662552398).
- PR #5 passed CI at `4fb2e19` [50667640151](https://github.com/sera1i/tracemask/actions/runs/50667640151), `8978c73` [50668591940](https://github.com/sera1i/tracemask/actions/runs/50668591940), `57366a5` [50673954079](https://github.com/sera1i/tracemask/actions/runs/50673954079) and `60f3082` [50726552098](https://github.com/sera1i/tracemask/actions/runs/50726552098).
