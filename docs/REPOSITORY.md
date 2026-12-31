# AgriMove | Repository maintenance

[Overview](../README.md) · [Setup](SETUP.md)

Use `agrimove_frontend/` and `agrimove-backend/` as the application roots. Keep cross-project documentation under `docs/`. The existing backend-specific notes in `agrimove-backend/docs/` include historical sprint material. Prefer the current migration runner, route definitions and manifests when reconciling older notes.

## Local items awaiting review

The following findings describe the working copy on 18 December 2026. No files were removed or relocated.

| Item | Finding | Suggested decision |
| --- | --- | --- |
| Same-named project directory inside the repository root | Contains a separate `.git` and README. | Check its branch, unpushed work and remotes before deciding whether to archive it outside this checkout. |
| `agrimove-backend/test-sprint4.js` and `verify-step-5d.js` | Each matched the SHA-256 hash of its counterpart in `scripts/`. | Check caller paths before consolidating the duplicate copies. |
| `test-tracking.js` and `test-invoice-analytics.js` in the backend root and `scripts/` | Same names, different contents. | Compare behavior and dependencies before choosing a canonical version. |
| `agrimove-backend/src/utils/seedCrops.js` | Uses Mongoose. The current setup uses PostgreSQL migrations. | Treat it as legacy and use the SQL catalog migration for a fresh install. |
| `check-new-files.js`, `check-syntax.js` and old verification wrappers | Local development helpers whose continued use needs confirmation. | Review package scripts and contributor workflows before retiring them. |
| Empty root file beginning with `{console.error` | Appears to be stray command output. | Leave it untracked pending approval. |
| Logs, coverage reports, build directories, credential exports and local environment files | Generated or private local material. | Keep out of Git. Review staged paths before publishing. |

The Windows Flutter plugin registrant (`.cc` and `.h`) and `generated_plugins.cmake` are already tracked. New ignore rules cannot untrack them. Keep their current index entries until there is approval to change tracking and the Windows build has been checked.

## Before publishing

- Check `git status --short` and `git diff --cached --stat`. Ignore rules do not remove already tracked files.
- Include both dependency lockfiles, SQL migrations, the placeholder environment template and the application captures.
- Exclude credentials, database exports, signing keys, local editor state, test snapshots and generated builds.
- Check that the frontend and backend changes referenced by the documentation are included in the intended release. A local working tree can contain features absent from the remote branch.
