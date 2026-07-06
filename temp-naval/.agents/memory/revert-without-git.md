---
name: Reverting checkpoints without destructive git
description: How to handle "undo the last N changes" requests safely in this environment
---

When a user asks to revert the last N operations/checkpoints, do not run `git reset`, `git checkout`, or other destructive git commands directly — they are restricted for the main agent and must go through a project task if truly needed.

Instead:
1. Identify the N most recent checkpoints/commits and confirm what each one changed (read the checkpoint messages / diffs).
2. Manually restore the affected files to their prior content using `write`/`edit`, based on content already read/seen earlier in the session (or via `git show <prior-commit>:<path>` read-only to fetch old content).
3. Verify with a typecheck and a `git diff --stat` (read-only, with `--no-optional-locks`) that only the intended files changed back.

**Why:** Destructive git operations are gated behind project tasks in this environment; read-only git and manual file edits are not.
**How to apply:** Any "undo my last change(s)" or "revert to before X" request — reconstruct file state by hand rather than reaching for git history-rewriting commands.
