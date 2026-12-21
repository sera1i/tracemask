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

# Benchmark #2 · Blind Defect Audit — `low` vs `high` without Test Oracle

Both arms reviewed the same history-free, test-free export of the public [bench/audit-target snapshot](https://github.com/sera1i/tracemask/commit/1d5a218). Neither arm executed code. The seeding session separately compared eight triggers and eight controls against the parent, using component simulation for the web cases. The mutation diff and session reports were checked after the blind reviews. Only the unseeded findings were considered for fixes on merged main (`8442fdd`).

## Ground-truth answer key

| ID | Class | Seeded change and observable failure |
| --- | --- | --- |
| D1 | Mapping | `text.ts` applies form decoding to URL values, merging literal plus and encoded space identities. |
| D2 | Mapping | `scan.ts` strips a leading UTF-8 BOM, shifting offsets and losing the original prefix. |
| D3 | Overlap | `candidates.ts` ties `bearer` with provider keys, letting lexical order demote a GitHub key. |
| D4 | Overlap | `candidates.ts` includes the previous cell in the coverage check, rejecting touching half-open spans. |
| D5 | Restore | `restore.ts` trims both snapshots before comparison, dropping trailing whitespace edits. |
| D6 | Restore | `restore.ts` counts duplicate raw spellings separately and rejects unambiguous edits. |
| D7 | Privacy | `App.tsx` conditionally clears the edited snippet, leaving it available after reset. |
| D8 | Privacy | `App.tsx` hides the opaque-body warning when the same archive also has findings. |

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

## Unseeded findings on main

Four shared reports, one unique to A and five unique to B give ten distinct findings. Nine fixes ship together on `fix/bench2-hardening` with [regression tests](../tests/bench2-audit-regressions.test.ts).

| # | Found by | Finding | Hardening disposition |
| --- | --- | --- | --- |
| 3 | Both | Binary skip ends used byte counts | Fixed. Count UTF-16 units after UTF-8 decoding with replacement for malformed binary bytes. |
| 4 | Both | Short raw API key headers escaped detection | Fixed. Accept both header spellings case-insensitively. |
| 6 | Both | Apostrophes exposed raw URL credential suffixes | Fixed. Keep internal apostrophes and preserve paired outer quotes. |
| 8 | Both | Moving a HAR parameter into encoded form text could introduce another parameter | Fixed. A distinct parameter layer makes restore reject the move. |
| 7 | A only | A rejected dotted prefix consumed a valid JWT | Fixed. Check overlapping candidate starts. |
| 1 | B only | Colliding output paths could publish a plaintext vault | Fixed. Compare resolved paths and canonical parents, then exclusively create the sanitized file first. |
| 2 | B only | Explicit paths followed directory symlinks | Fixed. Inspect each operand component before walking. |
| 5 | B only | A log label consumed a following sensitive assignment | Fixed. Scan labels independently of bounded payload checks. |
| 9 | B only | Raw authorization payloads could restore in ordinary text | Fixed. Route them through the restricted header context. |
| 10 | B only | Bracketed IPv6 placeholders fail URL parsing | Deferred. Locked contract case 05 requires `[TM_IPV6_01]` in the authority. A valid host representation needs a coordinated contract change. |

## Comparison

With the visible Benchmark #1 oracle, low saved about 35% of total tokens at 297/297 parity. In the blind audit, high spent 21.2% more total tokens and 28.9× as many reasoning tokens. Seeded recall tied. High found more unseeded issues across multi-step file handling and privacy boundaries, while low alone caught the dotted JWT miss. These are single paired runs. Usage comes from the supplied records. No independent clean-control score or audit durations were supplied.
