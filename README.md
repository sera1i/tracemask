# TraceMask

[Open the live workbench](https://tracemask.vercel.app) · [Codex evidence](codex-evidence-pack/README.md) · [Benchmark results](codex-evidence-pack/benchmarks.md)

TraceMask replaces sensitive values in debugging material with reversible placeholders. Repeated values stay recognizable across a trace, so a teammate can follow a request without seeing the original values. Review the output and warnings before sharing. Detection can miss sensitive material, especially in opaque bodies.

## Try it in a minute

1. Pick a synthetic preset. Choose **Production Node/API Crash Log**, **Leaked .env Config**, **API JSON Payload with JWT & PII** or **Browser .har Network Capture**.
2. Presets sanitize automatically. For your own text, select **Sanitize**. The HAR example has seven findings. Compare the request and response to see repeated identities.
3. Switch to **Restore** and run it against the unchanged sanitized text. The in-memory vault restores the original exactly. **Clear session** resets the editors, results and vault. It cannot remove downloaded files or clipboard copies.

In **Live Secret Interceptor**, a shield blocks a thief reaching for the original (`BLOCKED`). The thief can catch and release only a masked decoy (`MASKED`). Move the pointer to shift the view. With reduced motion enabled, the scene starts still. Select **Play** to animate it or **Pause** to stop. Your choice survives changes to the system motion setting.

The interactive `<canvas>` adds no dependencies and runs under a strict CSP. The Dark/Light theme stays in memory. The workbench writes nothing to browser storage. The React workbench processes text locally without sending inputs or mappings off-device. Vault export is optional and **contains plaintext originals**. Keep it private and use only a trusted matching vault.

## Run locally

Use Node 22+ and npm. Development uses Node 22.22.1 and npm 11. ESLint needs at least 22.13 on Node 22. From a clean checkout, run `npm ci` and then `npm run dev` for the workbench.

For a CLI round trip in a fresh ignored directory, use a POSIX shell.

```sh
npm run build:cli
node dist-cli/cli/index.js --help
mkdir -p .tracemask
printf 'INFO client=192.0.2.%s\n' 42 > .tracemask/demo.txt
node dist-cli/cli/index.js sanitize .tracemask/demo.txt --format raw --out .tracemask/masked.txt --vault-out .tracemask/demo.tmvault
node dist-cli/cli/index.js restore .tracemask/masked.txt --vault .tracemask/demo.tmvault --out .tracemask/restored.txt
cmp .tracemask/demo.txt .tracemask/restored.txt
node dist-cli/cli/index.js scan .tracemask/masked.txt --json --fail-on-findings
npm run scan:self
```

Omit the input or pass `-` for stdin. Sanitize and restore default to stdout and create new output files only. Sanitize and scan accept `--format auto|raw|env|json|har`. Scan accepts multiple paths and repeated `--exclude PATH` options. It reports file numbers and UTF-16 offsets. Check skips before interpreting a clean result.

The CLI exits **0** on success, including findings in an ordinary scan, **1** for findings with `--fail-on-findings` and **2** on errors. The separate self-scan checks Git-tracked files except the synthetic fixture module. It returns 1 for changed, missing or extra reviewed matches and 2 for scan failures.

## Architecture and privacy

- [Core](src/core/) is pure, dependency-free TypeScript shared by the [web](src/web/) and [CLI](src/cli/) adapters. It resolves overlaps before editing and fails closed if a sensitive span would remain partially exposed. Restore checks context so an edited placeholder cannot move between incompatible fields.
- The [live build](https://tracemask.vercel.app) at `0bd80bf` loads same-origin static assets. Both the HTML policy and [deployed response headers](vercel.json) set `connect-src 'none'`, blocking Fetch, XHR, WebSocket and similar connections. Other resource loads have separate rules.
- An earlier offline Chromium smoke test observed no post-load requests or browser storage writes through the monitored APIs. That observation covers the tested flows only. The live smoke test had no DevTools network recording.

## Verify

| Command | Coverage |
| --- | --- |
| `npm run typecheck` | Strict web, tests, core and CLI projects |
| `npm run lint` | ESLint and core import boundaries |
| `npm run build` | CLI and static workbench in `dist/web` |
| `npm run build:cli` | Node executable in `dist-cli` |
| `npm test` | Contracts, properties, regressions, CLI integration, presets and static checks |
| `npm run test:performance` | Four ordinary synthetic documents, 10 seconds per process. Adversarial ReDoS testing is outside this check. |
| `npm run test:fuzz` | 1,000 generated valid templates per format, 4,000 total |
| `npm run scan:self` | Compare tracked findings with reviewed locations and digests |

## Two paired Codex benchmarks

| Task | Low effort | High effort | Result |
| --- | --- | --- | --- |
| B1 · Oracle-guided core from `9a739da` | `bench/core-light` at `c146bcf`, 297/297, 43,177 tokens | `feat/core-engine` at `839aebc`, 297/297, 66,881 tokens | Low used 35.4% fewer total tokens. High was retained for modularity. |
| B2 · Blind static audit of `bench/audit-target` at `1d5a218`, without tests or history | 13 findings (8/8 seeded, 4 shared, 1 unique), 46,473 tokens | 17 findings (8/8 seeded, 4 shared, 5 unique), 56,318 tokens | High used 21.2% more total tokens. [PR #5](https://github.com/sera1i/tracemask/pull/5) merged fixes and regressions for 9 of 10 distinct unseeded cases at `185a8c7`. |

[PRs #1–#10](codex-evidence-pack/README.md#merge-and-workflow-record) merged through `0bd80bf`. Local verification passed 355/355 tests across 9 files. `scan:self` checked 51 tracked files with no unexpected findings.

Each comparison used one run per arm. See the [stage log](codex-evidence-pack/stage-log.md), [model discipline log](codex-evidence-pack/model-discipline-log.md), [manual review checklist](.agents/skills/audit-sanitizer/SKILL.md) and [CI workflows](.github/workflows/).
