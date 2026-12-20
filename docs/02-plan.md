# TraceMask · Stage 2 — Plan

This blueprint implements the [Stage 1 contract](01-understand.md) in later stages. The five approved decisions are opt-in plaintext export, atomic rejection of malformed structured input, context-gated entropy, CLI statuses 0/1/2 and isolated ReDoS tests. All behavior and measurements below are targets.

## One engine, three surfaces

Use one npm repository and commit package-lock.json at setup. Enable strict TypeScript, noUncheckedIndexedAccess and exactOptionalPropertyTypes. Separate compiler configurations keep Node and DOM globals out of src/core/. Enforce import boundaries in lint. No runtime dependencies in core.

- src/core/ owns source readers, bounded detectors, entropy, span resolution, allocation, rendering, validation and restore. Pure functions receive strings and explicit options. No mutable module state, platform APIs, I/O, clock or randomness. Use pure byte and Unicode helpers for percent escapes and JWT base64url.
- src/cli/ supplies Node 22+ I/O. Compile CLI and core together with tsc (ES2022, NodeNext, ESM package, explicit .js relative imports, src root, dist-cli output). Map the tracemask bin to dist-cli/cli/index.js with a Node shebang. CI can invoke node dist-cli/cli/index.js directly.
- src/web/ bundles the same source with React, TypeScript and Vite. Build static assets to dist/web, separate from CLI cleanup. Vercel runs npm run build and serves only dist/web. Bundle presets, fonts and icons locally. No API, analytics, third-party embeds or runtime fetch. Set connect-src 'none' in production.
- tests/ uses Vitest, seeded fast-check generators, child processes and browser automation. Keep synthetic cases labeled. See [command inventory](../AGENTS.md), .agents/skills/ and .github/workflows/ below.

## Core API

These declarations specify the contract only. Offsets are half-open UTF-16 code units. SpanMatch refers to original source, Finding.output to sanitized source. Private candidates and vaults must never reach reporting code.

~~~ts
type FormatKind = 'auto' | 'raw' | 'env' | 'json' | 'har'
type Format = Exclude<FormatKind, 'auto'>
type DetectorId = 'pem' | 'jwt' | 'openai' | 'aws' | 'github' | 'stripe'
  | 'bearer' | 'userinfo' | 'query' | 'cookie' | 'field'
  | 'email' | 'ipv6' | 'ipv4' | 'entropy'
type Layer = 'raw' | 'json-value' | 'json-key' | 'env-bare' | 'env-single'
  | 'env-double' | 'comment' | 'url' | 'form' | 'header' | 'cookie'
type Context = readonly Layer[] // outermost first
interface Range16 { readonly start: number; readonly end: number }
interface SpanMatch extends Range16 {
  readonly detector: DetectorId
  readonly decoded: string
  readonly context: Context
}
interface Finding extends Range16 {
  readonly detector: DetectorId
  readonly id: string
  readonly output: Range16
}
interface Occurrence {
  readonly output: Range16
  readonly token: string
  readonly context: Context
  readonly raw: string
}
interface VaultEntry {
  readonly id: string
  readonly type: DetectorId
  readonly decoded: string
  readonly occurrences: readonly Occurrence[]
}
interface SanitizeVault {
  readonly version: 1
  readonly format: Format
  readonly maskKeys: boolean
  readonly sanitized: string
  readonly entries: readonly VaultEntry[]
}
interface SanitizeOptions {
  readonly format?: Format
  readonly maskKeys?: boolean
}
interface Skip extends Range16 { readonly reason: 'binary' | 'base64' }
type ErrorCode = 'INVALID_JSON' | 'INVALID_HAR' | 'INVALID_BODY'
  | 'INVALID_ENV' | 'INVALID_ESCAPE' | 'DUPLICATE_KEY' | 'OVERLAP'
  | 'COLLISION' | 'LIMIT' | 'INVALID_OUTPUT' | 'INVALID_VAULT'
  | 'AMBIGUOUS_RESTORE' | 'INCOMPATIBLE_CONTEXT'
interface Failure {
  readonly ok: false
  readonly code: ErrorCode
  readonly offset?: number
}
type SanitizeResult = Failure | {
  readonly ok: true
  readonly text: string
  readonly findings: readonly Finding[]
  readonly skipped: readonly Skip[]
  readonly vault: SanitizeVault
}
type RestoreResult = Failure | {
  readonly ok: true
  readonly text: string
  readonly restored: number
}
declare function sanitize(input: string, options?: SanitizeOptions): SanitizeResult
declare function restore(input: string, vault: unknown): RestoreResult
~~~

Omit format for auto selection and default maskKeys to false. Auto recognizes object/array prefixes after whitespace, routes parsed log.entries envelopes to HAR and assignment-shaped documents to ENV, otherwise Raw. Explicit mode covers scalar JSON and ambiguous logs. CLI auto gives .har, .json and .env variants priority. Once selected, never downgrade on failure. Use iterative readers with explicit limits (proposed 128 nesting levels across layers and 16 Mi UTF-16 units per input). Reject exceeded budgets before publishing results. Validate the whole result with the selected grammar, including nested bodies. Return only code and optional original location on failure.

## Read the source without rewriting it

1. Build a lossless token stream. For JSON, validate the complete grammar including numbers, separators, escapes and end of input. Maintain a stack of object members and array indices, preserving duplicates by occurrence. Never stringify a parsed document. Keep keys for context and visit string values only. Optional key masking checks final decoded member names per object and rejects duplicates. Protect HAR schema keys.
2. For each decoded unit keep its source range. Literal characters map directly. Escaped `\"` and `\\` consume two source units, `\n` decodes to one newline and `\uXXXX` consumes six. Treat surrogate pairs as indivisible boundaries. Project a decoded interval from its first raw start to its last raw end through every enclosing map. Reject split escapes or invalid boundaries. Encode replacement text from inner to outer, escaping quotes, backslashes and controls at each JSON layer. Splice only mapped ranges. Leave whitespace, CRLF, number spelling, ordering and all non-string types intact.
3. For a synthetic example, the two values in `["a@example.test","\u0061@example.test"]` share one email ID. Their occurrence records retain distinct raw slices. Restoring the second slice reinstates its six-character escape even inside another encoded body.
4. For .env, retain line terminators, blank lines, indentation, optional export plus whitespace, simple ASCII identifier, spacing around =, delimiters and trailing trivia. Single quotes are literal. Double quotes decode escaped quote, backslash and n/r/t using the same maps. Bare values allow escaped delimiters. Treat an unescaped # outside quotes at a comment boundary (start or after whitespace) as comment text, scan separately. Preserve quoted #. Reject unclosed quotes, unsupported continuations or trailing non-comment syntax. Never evaluate substitutions. Scan values by shape and name, leaving ordinary PORT, NODE_ENV, flags and public URLs unchanged.
5. For HAR validate JSON, log object, entries array and request/response structures. Check types of visited fields and name/value arrays, reject ambiguous duplicate structural fields. Read names before processing values regardless of member order. Scan both sides' headers case-insensitively, keeping Authorization schemes, masking API key payloads, splitting Cookie pairs and retaining Set-Cookie attributes. Inspect cookies arrays, request.url userinfo and query components, queryString, postData.params, postData.text and response.content.text. Preserve names and separators. Split URL/form delimiters before UTF-8 percent decoding with source maps (+ means space in forms). Use unreserved replacements. Parse declared JSON and +json bodies and JSON-shaped plaintext recursively through composed maps. Malformed JSON bodies fail the archive. Scan other plaintext as Raw or form fields. Record opaque binary/base64 skips and exclude those leaves from generic scanning. Preserve field types and structure, without updating lengths or promising replay.

### Detection and resolution

Apply Stage 1 bounded provider shapes, paired private PEM boundaries, plausible JWT header and claims objects (no signature check), Bearer payloads, email and validated IP literals excluding ports. Parse URLs into independent components. Prefer specific readers for composite fields so a generic match cannot swallow syntax. Explicit credential fields and named token parameters mask nonempty payloads even when short. For entropy-only candidates require a sensitive field hint, 24–256 ASCII token characters, at least three classes (upper, lower, digit, punctuation) and Shannon entropy −Σ p log₂ p ≥ 4.0 bits/character. Exclude UUIDs, Git SHAs, ordinary URLs, paths, data URIs and benign encoded assets. Never suppress explicit credentials on those grounds.

| Priority (first wins) | Detector IDs |
| --- | --- |
| 1 | pem |
| 2 | jwt |
| 3 | openai, aws, github, stripe |
| 4 | bearer |
| 5 | userinfo, query, cookie, field |
| 6 | email |
| 7 | ipv6 |
| 8 | ipv4 |
| 9 | entropy |

~~~text
project every nonempty payload into original coordinates before edits
sort by (priority ascending, length descending, start ascending, detector ASCII ascending)
for candidate in sorted order
  accept if no intersection with accepted intervals, else defer
for each deferred interval
  if union of accepted intervals does not cover it completely, fail OVERLAP
sort winners by original start and group by exact decoded string
choose each group's best priority and lexical detector, then allocate in first-use order
render edits from right to left and derive output ranges by cumulative length deltas
~~~

Touching ranges do not intersect. Use an ordered interval index and merged coverage sweep. Identical detector and range must agree on decoded payload and context or fail. A Bearer JWT gets one JWT ID. A provider key in a URL password wins over userinfo. Finding.detector retains the local winner. VaultEntry.type determines the shared ID without normalization or trimming.

Reserve every TM_TYPE_NN substring (uppercase detector, decimal suffix of at least two digits) in source and every decoded layer, including wrapped forms. Start per-type counters at 01 per operation. Skip reserved and issued IDs globally. Emit `<<TM_TYPE_NN>>` in ordinary text and bare TM_TYPE_NN in assignments, URL/form and restricted header or cookie payloads. Recognize wrapped forms first and bare markers only at grammar boundaries or outside ASCII word characters. Reparse and compare marker ranges against intended occurrences and surviving existing markers across layers. Retry accidental collisions with the next free ID, failing COLLISION on impossible boundaries or after 32 retries. Never emit a partially checked document.

### Restore once

Keep the full sanitized snapshot in the private vault to distinguish unchanged input without a hash or platform dependency. This increases local export size. Validate version, shape, allowed types, unique IDs, wrapper/context consistency, ranges, non-overlap and exact token slices. Reconstruct the original privately from the snapshot and raw records and require deterministic re-sanitization to reproduce the snapshot and canonical records. Reject inconsistencies. This checks consistency only. Accept vaults solely from trusted local sources.

Scan the supplied text once for complete markers using the vault grammar and layer maps. Ignore unknown IDs. For exact snapshot equality, select by output offset and insert the recorded raw slice verbatim. For edits require a compatible layer stack and wrapper and one distinct original spelling for the matching context. Encode decoded content inside out for that context, rejecting ambiguity, unsafe delimiters or incompatible moves. Preserve all intervening edits. Never rescan inserted text for replacement. Validate the reconstructed grammar before release. Copied issued tokens count as references. Preview locally before sharing.

## CLI and workbench

~~~text
tracemask sanitize [file|-] [--format auto|raw|env|json|har] [--mask-keys] [--vault-out FILE]
tracemask restore [file|-] --vault FILE
tracemask scan [--fail-on-findings] [--format auto|raw|env|json|har] [file|- ...]
~~~

Default stdin, strict UTF-8 preserving BOM and line endings, no added newline on transformed stdout. Buffer until checks succeed. Only explicit vault-out writes a separate new local file (exclusive creation, mode 0600 on POSIX) after a plaintext warning on stderr. No default persistence. Scan discards vaults, reports only safe file locations, offsets, categories, counts and skips. Diagnostics use codes without snippets. Return 0 for success including unflagged findings, 1 only for flagged findings, 2 for usage, input, vault, conflict or I/O errors even if other files have findings.

For scan:self build CLI then feed git ls-files -z via a Node adapter, without shell interpolation. Scan tracked text, report binary skips and reject unreadable files. Use explicit format overrides for mixed prose. Include the synthetic email example in this plan in the expectation list. Keep test positives in dedicated files with reviewed expected path, category, offsets and counts. Compare exact findings, fail on missing or extra matches and flag all other findings. Never exempt the tests tree.

The first screen needs no login. Put four one-click synthetic presets in the top bar — Production Node/API Crash Log, Leaked .env Config, API JSON Payload with JWT & PII and Browser .har Network Capture. Add Auto / Raw / .env / JSON / HAR and the badge “100% Local — Zero Network Requests” for processing after page load.

Show Input beside highlighted Sanitized Output / Diff, stacked on narrow screens. Render text safely, with keyboard-accessible category count chips that jump to spans. Show skipped bodies and a reminder to review for missed secrets. Clear stale results on edits or errors. Reset clears input, output and vault.

In the Round-Trip Demo, “Copy Safe Output for Codex” copies only sanitized text. Offer a paste-back box and “Test Local Restore” with strict equality against the original, plus a separate edited-result preview. Disable export until explicit acknowledgment of “Plaintext vault contains original secrets. Keep local. Never share or commit.” Download a local Blob as tracemask.tmvault.json and revoke its URL. No automatic storage.

## Stage 4 verification matrix

| Gate | Vitest suite under tests/ | Required evidence |
| --- | --- | --- |
| 1 | detection.test.ts | 100% annotated spans, zero safe findings and unchanged controls including entropy boundaries, UUIDs, SHAs, assets, paths and config |
| 2 | roundtrip.property.test.ts | Exact unchanged restore, CRLF, Unicode, repeated mixed spellings, lookalikes, nested HAR, edited neighbors, invalid vaults and no recursive expansion |
| 3 | formats.test.ts | Independent strict parse, same structure/types, duplicate member checks, inner JSON and ENV quote/name parity, zero partial output on invalid inputs |
| 4 | resolution.test.ts | Shuffle detectors, compare browser and CLI results, check deterministic disjoint winners, conflicts, reservations and boundary retries |
| 5 | scaling.redos.test.ts | Bounded-pattern review plus isolated timing gates below |
| 6 | privacy.browser.test.ts | Instrument requests and persistent writes after load through all presets, export and restore. Require zero, inspect CLI and Action logs for synthetic canaries |
| 7 | cli.integration.test.ts | Spawn compiled bin, assert 0/1/2 including mixed errors, verify clean and planted-positive Action outcomes on real runs |
| 8 | presets.browser.test.ts | One click per preset and Stage 1 checks, repeat against public Vercel URL and verify CLI from clean checkout |

Use seed 20261220 with 64 valid generated documents per explicit format (256 total), varying separators, escape depth, repeats, marker adjacency and safe fields. Assert equality, parseability, deterministic output, untouched slices and disjoint ranges for each. Generate invalid/conflict cases separately. Record seed and shrink path, suppress raw counterexample output. Nightly run 1,000 per format with recorded rotating seed.

Review each detector for ambiguous nested repetition. On a fixed runner profile and pinned Node patch, warm each isolated child before timing seven trials per near-miss family (unterminated PEM, long dotted tokens, email, URL and escape runs) at 64/128/256/512 KiB. Parent kills any trial exceeding 2 seconds. Fail if median exceeds 3× previous median when previous median exceeds 10 ms. Log sizes, medians and environment only. Timing checks cannot prove complexity.

## Preregistered Light vs. High comparisons

No runs yet. For each pair freeze commit, prompt, model version, tools, synthetic inputs, time cap (45 minutes per arm) and hidden scoring suite before either run. Use clean independent worktrees and fresh sessions with no access to the other output. Change only reasoning effort. Run Light first for A and High first for B. Preserve patches or reports separately. Record actual settings, checks and exposed usage only. Mark unavailable arms unrun. Report paired results even on failure, without generalizing from one pair.

- **A · Stage 3 implementation, Stage 4 scoring.** Implement overlap and JSON/HAR projection against identical starter interfaces. Freeze 40 held-out cases (10 precedence, 10 conflict/collision, 10 JSON, 10 HAR). Pass requires 40/40 expected outputs or typed failures, exact restore and strict parsing on every success, 256/256 generated cases, clean lint and typecheck. Compare case counts and regressions before elapsed time.
- **B · Stage 5 audit.** Review the same isolated synthetic core snapshot with eight preverified seeded defects (two each in mapping, overlap, restore and privacy) plus eight clean controls. No fixes during audit. Blind-score unique reports by location, reproducible failing case and correct impact against a sealed answer key. Require 8/8 recall, zero false positives and a reproducer for every hit. Independently verify unexpected real defects before classifying them. Never merge seeded defects.

## Review and automation

Stage 5 uses real codex/ feature branches and draft PRs after publication authorization. Request @codex review on GitHub when authorized. Record PR URL, reviewed SHA, actual comments, dispositions, fix hashes, rerun links and unresolved issues. Record unavailable reviews honestly.

Stage 8 adds .agents/skills/audit-sanitizer/SKILL.md to run typecheck, lint, tests, build, isolated timing and scan:self, then validate stage/chat links, model rows, evidence paths and absence of private exports. Report failures and missing evidence without inventing results.

- .github/workflows/ci.yml on push and pull_request uses read-only contents, checkout, Node 22, npm ci, browser prerequisites, npm run typecheck, npm run lint, npm run build, npm test and npm run scan:self. Exercise the CLI with clean and synthetic positive controls, asserting expected statuses. No vault artifacts or secret-bearing logs.
- .github/workflows/scheduled-fuzz.yml runs nightly at 03:17 UTC (17 3 * * *) and manually with the same setup, build, regression suite, extended seeded properties and npm run test:redos on the fixed profile. Retain safe seed, timing, commit and run links. Distinguish manual and scheduled evidence.
