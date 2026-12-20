# TraceMask · Stage 1 — Understand

This is a proposed v1 contract. All tests and demo behaviors below are targets.

## What goes wrong

A developer pastes a crash trace into Codex or ChatGPT, attaches a browser HAR to Jira, or shares an API response or .env excerpt in Slack. A useful error can sit beside a database password, session cookie, customer email or internal address. Those values can enter chat history, issue exports and other people's debugging copies. A HAR can repeat one token in a request URL, a query list and an escaped response body.

A blanket [REDACTED] makes two different users look identical and hides which request retried. Replacing a whole quoted JSON value with bare [REDACTED] introduces invalid JSON. Matching through an escaped quote can consume the next field. Developers need a shareable trace that retains these distinctions and a way to apply suggested fixes locally.

## One local workflow

1. Paste or open text in the zero-login Vercel Web Workbench. A pure TypeScript core assigns stable typed tokens such as `<<TM_JWT_01>>`. Review findings and the sanitized preview before sharing. Detection can miss secrets. Pseudonyms still reveal equality.
2. Keep the mapping in memory by default. Explicit local export to `*.tmvault.json` is sensitive plaintext, equivalent to the originals. Never include it in a prompt, analytics, repository, CI artifact or diagnostic. Clear in-memory mappings on reset. No automatic browser persistence.
3. Paste back the fixed snippet and restore with the matching vault. Preserve unrelated edits. An unchanged document must satisfy `restore(sanitize(x)) === x` with its vault, including whitespace, escaping and line endings.
4. The Node CLI shares the same core for `sanitize`, `restore` and `scan --fail-on-findings`. Keep mappings separate from sanitized stdout. Scan reports only locations, categories and counts. The GitHub Action runs the CLI on checked-out files without exporting a vault. CI will self-scan tracked text and explicitly account for synthetic positive fixtures without ignoring the entire test tree.

## Input boundaries

- **Raw logs and stack traces** retain indentation, timestamps, line endings and unmatched text. Recognize multiline PEM blocks and header and URL contexts.
- **.env** supports blank lines, comments, optional export, simple names, unquoted values and single/double quotes. Preserve quotes, spacing, escapes and comments. Use shell-inert ASCII tokens such as `TM_JWT_01` in assignments. Never execute substitutions. Reject unsupported assignment syntax in explicit mode. Scan comments as text.
- **JSON** validates before editing. Walk original source tokens, match decoded string values and map offsets back to complete raw escape sequences. Preserve keys by default, scalar types, object order, duplicate members, number spelling and all untouched bytes. Explicit key masking must reject duplicate resulting names. Escape replacements for their enclosing string. Never reserialize the whole tree.
- **HAR** validates the JSON envelope and expected log.entries array. Preserve entries and field types. Inspect header name/value pairs, Authorization and Cookie/Set-Cookie values, cookie arrays, URL query parameters, queryString arrays and plaintext JSON bodies including response.content.text. Treat named token parameters and individual cookie values as sensitive. Retain delimiters, schemes, names and cookie attributes. Reapply nested escaping from inside out. Report opaque binary/base64 bodies as skipped. No claim of replay fidelity or updated content lengths.
- Use explicit modes for structured inputs. Reject malformed declared structures without partial output or silent fallback. Revalidate output in the same mode. In URLs use unreserved ASCII tokens. Identical logical IDs may have different wrappers by context.

## Detection and identity

Only clearly labeled synthetic fixtures may exercise these rules. Never contact an issuer to check validity.

- Match bounded provider-specific shapes for OpenAI, AWS access key IDs, GitHub and Stripe. Use sensitive field names for opaque secrets such as AWS secret keys. Match generic Bearer payloads and compact three-part JWTs with plausible decoded JSON header and claims. No signature verification.
- Parse database and authentication URLs into components. Mask userinfo credentials separately and sensitive query values, keeping host, port and path available for independent detection. Mask complete private-key PEM blocks with paired boundaries. Recognize email addresses and validated IPv4 and IPv6 literals, including bracketed hosts. Exclude ports and surrounding punctuation.
- For entropy alone require an explicit sensitive assignment or field (e.g. secret, password, token, api_key), 24–256 ASCII token characters, at least three character classes and Shannon entropy ≥ 4.0 bits per character. Compute −Σ p log₂ p over character frequencies. Exclude UUIDs, Git SHA forms, ordinary URLs and paths, and known benign base64 content such as data URIs and encoded asset fields. Base64 appearance alone proves nothing. Explicit provider or credential context takes priority over entropy exclusions. Calibrate against positive and safe controls in Test.

### Exact overlap policy

Collect candidates before mutation. Represent only the sensitive payload as a half-open interval in original UTF-16 source offsets. A Bearer candidate excludes its scheme. A URL credential excludes separators. Project nested matches into the same source coordinates.

Rank highest first in this order.

1. Complete PEM private key
2. JWT
3. Provider key
4. Bearer payload
5. URL credential, sensitive query, cookie or explicitly sensitive field
6. Email
7. IPv6
8. IPv4
9. Entropy

Within a rank prefer longer source span, then earlier start, then lexical detector ID. Accept in rank order, discarding any candidate intersecting an accepted span. Touching intervals are disjoint. If discarded coverage would leave part of a known sensitive payload visible, fail closed with a location-only conflict error. Apply accepted edits right to left. A Bearer JWT gets one JWT token. An API key occupying a URL password gets one provider token.

### Correlation, collisions and restore

Group accepted occurrences by exact decoded secret, case-sensitive, without trimming or Unicode normalization. Choose the highest-ranked type observed for that value across the document. Number distinct values per type from 01 in first-source order. Reset per operation. Same input and options yield identical sanitized text.

Before allocation reserve every token-like ID already present in raw or decoded text across all supported wrappers. Skip reserved IDs globally. Check the finished output for accidental new token boundaries and retry with the next free ID if needed. Vault entries record only issued tokens, original decoded values, context and per-occurrence raw spellings. For example, a literal letter and its JSON Unicode escape may share one ID while requiring different restoration bytes.

Restore complete issued tokens in one pass, never recursively. Leave pre-existing and unknown markers untouched. Use occurrence records for exact unchanged round trips. In edited snippets restore only unambiguous tokens in compatible contexts with appropriate escaping. Reject ambiguous spellings, incompatible contexts or invalid vaults without partial disclosure. A copied issued token is indistinguishable from an intentional reference. Require local preview before sharing any restored result.

## Four one-click synthetic presets

| Preset | What the judge can check |
| --- | --- |
| Production Node/API Crash Log | Follow a repeated Bearer payload, DB credentials, user email and internal IP across retry lines and stack frames. Distinct users keep distinct IDs. |
| Leaked .env Config | Mask realistic synthetic provider keys and quoted secrets. Keep PORT, NODE_ENV, public base URL and feature flags unchanged. |
| API JSON Payload with JWT & PII | Parse nested output, compare repeated JWTs and escaped email spellings, then restore and compare the exact source. |
| Browser .har Network Capture | Inspect Authorization, Cookie, query tokens and embedded response JSON. Parse both the archive and inner body after masking. |

## Non-goals

No backend server, telemetry, uploads, remote validation, LLM calls inside the sanitizer, or binary/PDF parsing in v1. Hosting serves static assets. Sanitization and restore require no outbound traffic.

## Acceptance gates

1. Every annotated positive fixture masks all expected sensitive spans. Every safe fixture produces zero findings and byte-identical output, including UUIDs, Git SHAs, benign base64, normal URLs, paths and safe config.
2. Every supported fixture and generated valid case restores exactly with its own vault. Include CRLF, Unicode, mixed escapes, duplicate values, literal placeholder lookalikes and nested HAR JSON. An edited snippet retains unrelated changes.
3. All valid JSON/HAR outputs parse strictly, preserve structure and types, and retain parseable nested JSON bodies. All supported .env outputs reparse with the same names and quoting. Malformed declared inputs produce no partial output.
4. Repeated runs and browser/CLI comparisons yield identical sanitized text for identical options. Shuffle detector enumeration and verify unchanged winners, no intersecting edits, correct conflict errors and no collisions.
5. Require zero catastrophic backtracking. Review every detector for bounded or linear matching and reject ambiguous nested repetition. Run adversarial near-misses at 64, 128, 256 and 512 KiB in isolated workers on a fixed CI runner. Fail on any 2-second case timeout or greater than 3× median execution time per doubling above a 10 ms baseline. These checks provide regression evidence, not a formal complexity proof.
6. After initial page load, instrument all four presets through sanitize, export and restore. Require zero outbound requests and no automatic persistent storage. Check CLI streams and Action logs for zero original secret values outside intentional restore output or vault export.
7. CLI success returns 0, including unflagged scans with findings. Flagged scans return 0 when clean and 1 on findings. Usage, input, I/O, conflict or vault errors return 2 and take precedence. Verify the Action passes clean input and fails on a planted synthetic finding.
8. All four presets load in one click without login and pass their stated checks. A clean checkout must support documented CLI setup and the public deployment must run the same examples.
