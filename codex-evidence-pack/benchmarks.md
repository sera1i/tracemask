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

# Benchmark #2 · Defect hunting (unexecuted)

Without a pre-locked test oracle, each arm will need to identify defects independently. This should better test reasoning depth.
