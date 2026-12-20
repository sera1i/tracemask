# TraceMask

## Verify first

- Run `git status --short --branch` before edits and inspect `git diff` plus new files afterward.
- Stage 2 will confirm the package manager and lock these proposed commands. No scripts exist yet.
  - `npm run lint` and `npm run typecheck`
  - `npm test` and `npm run build`
  - `npm run scan` for the repository self-scan
- Update this guide when commands or boundaries change. Use configured Git identity only.

## Preserve the contract

TraceMask masks sensitive text for debugging and restores it locally. Read [the domain rules](docs/01-understand.md) before changing detection or serialization.

- Keep `src/core/` 100% pure, zero-dependency TypeScript shared by browser and Node CLI. Pass state explicitly. Keep filesystem, DOM, network, clocks, randomness and process access in adapters. The Action invokes the CLI.
- Preserve syntax, repeated-value correlation and exact round trips. Resolve overlaps before editing. Test escaping, collisions and safe controls for every relevant change.
- Make zero outbound calls during sanitization. Never upload inputs or mappings. Never log originals or vaults. Use clearly synthetic fixtures only. Keep real credentials out of all files, commits, evidence and CI output.
- Keep local exports in ignored paths. Check staged files before committing.
- Update both logs in `codex-evidence-pack/` after every lifecycle stage. Record each chat, actual checks and gaps. Never infer usage metrics.

## Browser

Prefer Obscura (`~/.local/bin/obscura`) when supported. Use another tool when requested, required or necessary.
