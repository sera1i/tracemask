---
name: audit-sanitizer
description: Manual checklist for requested TraceMask code reviews covering sanitizer correctness, ordinary performance, CLI diagnostics and workbench privacy.
---

# Manual TraceMask review

Use local synthetic data only. Record reviewed paths, commands, counts, failures and unchecked items. Keep originals, vaults and generated cases out of logs.

- Inspect `git status --short --branch`, the diff and new files against the domain rules in `docs/01-understand.md`. Confirm pure core imports and explicit per-operation state.
- Check annotated positives and unchanged safe controls. Verify ranked overlap winners, disjoint UTF-16 ranges, touching spans, conflict rejection and reservation of existing markers. Confirm repeated decoded values share IDs and separate operations reset them.
- Check exact restore across quoting, escapes, line endings and nested HAR JSON. Verify edited restore respects context isolation, leaves unrelated edits alone and rejects ambiguous mappings without partial output.
- From a clean checkout use `npm ci`, then `npm run typecheck`, `npm run lint`, `npm run build`, `npm run build:cli` and `npm test`. Check `node dist-cli/cli/index.js --version`. Review CLI integration results for success and unflagged scans (0), flagged findings (1) and errors taking precedence (2). Check location-only diagnostics, separate streams and explicit plaintext export warnings.
- Run `npm run test:performance` for fixed ordinary documents and `npm run test:fuzz` for seeded valid templates. Replay with `TRACEMASK_FUZZ_SEED=20261220 npm run test:fuzz` or substitute the recorded decimal seed. Record timeout outcomes and safe totals. Run `npm run scan:self` and reconcile tracked coverage and reviewed matches.
- Open the locally served production build. After load, monitor network requests and storage writes through all four presets, sanitize, explicit local export, restore and reset. Check cookies, local and session storage, IndexedDB and Cache Storage. Require zero outbound requests and zero automatic persistence. Confirm reset clears results and mappings. Mark unavailable instrumentation as unverified.
