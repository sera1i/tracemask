# TraceMask

## Verify first

- Run `git status --short --branch` before edits and inspect `git diff` plus new files afterward.
- Use configured Git identity only. Update this guide when commands or boundaries change.

## Locked layout and commands

Follow the [technical plan](docs/02-plan.md). One strict TypeScript repository uses Node 22+ and npm. Use Node 22.22.1 and npm 11 for development and npm ci from a clean checkout. The CLI targets Node 22+, while ESLint requires at least 22.13 on the 22.x line. Keep package-lock.json committed.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite for src/web/ (React), unverified in Stage 3A |
| `npm run build` | Run build:cli and build static web assets to dist/web |
| `npm run build:cli` | Compile src/cli/ and src/core/ to dist-cli |
| `npm test` | Run Vitest (currently one smoke test) |
| `npm run test:redos` | Placeholder, exits 2 until Stage 4 |
| `npm run lint` | Check lint and core import boundaries |
| `npm run typecheck` | Check all strict TypeScript projects without emitting |
| `npm run scan:self` | Placeholder, exits 2 until the scanner exists |

Verified in Stage 3A: typecheck, lint, test, build and build:cli. Run the stub with `node dist-cli/cli/index.js --help`.

Use codex/ feature branches and draft PRs. Inspect staged paths and patches before committing. With authorization, publish and request @codex review. Record actual comments, fixes and reruns. Keep project skills in .agents/skills/ (planned audit-sanitizer/SKILL.md) and push/PR CI plus nightly fuzz in .github/workflows/ (ci.yml and scheduled-fuzz.yml).

## Preserve the contract

TraceMask masks sensitive text for debugging and restores it locally. Read [the domain rules](docs/01-understand.md) before changing detection or serialization.

- Keep `src/core/` 100% pure, zero-dependency TypeScript shared by browser and Node CLI. Pass state explicitly. Keep filesystem, DOM, network, clocks, randomness and process access in adapters. The Action invokes the CLI.
- Preserve syntax, repeated-value correlation and exact round trips. Resolve overlaps before editing. Test escaping, collisions and safe controls for every relevant change.
- Make zero outbound calls during sanitization. Never upload inputs or mappings. Never log originals or vaults. Use clearly synthetic fixtures only. Keep real credentials out of all files, commits, evidence and CI output.
- Keep local exports in ignored paths. Check staged files before committing.
- Update both logs in `codex-evidence-pack/` after every lifecycle stage. Record each chat, actual checks and gaps. Never infer usage metrics.

## Browser

Prefer Obscura (`~/.local/bin/obscura`) when supported. Use another tool when requested, required or necessary.
