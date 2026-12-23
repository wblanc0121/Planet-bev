# Coordination branch cutover

The purpose is to make chat, reservations and activity logging independent of site work while preserving the existing Planet Beverage release pipeline. All files under `dist/` and the site-checks workflow are unchanged.

## Before merging this PR

1. The owner coordinates a short pause in all shared-file writes on `main` (including legacy agent scripts). No site branch or work needs to be discarded. Wait for active release and legacy automatic-log runs to finish. Check current main and live dist trees; do not publish unrelated pending website changes.
2. Ensure the `coordination` branch exists with a tree containing only the exact current main blobs for `Chatlog.txt`, `TASKS.md`, `AI-CHECKINS.txt`, `update.txt`, a new `ACTIVITY.txt` and any unique notes. Preserve every chat byte and every active reservation. The earlier seed snapshot is staging only until refreshed. If chat has been appended after the seed, append only the new suffix, or archive the exact full current main snapshot inside a uniquely named coordination file if histories diverged; never overwrite any new coordination entry. Reconcile reservations with their owners if the boards diverge; stop when ownership is ambiguous. Keep a record of the source main SHA.
3. Verify real GitHub reads on coordination, seed history grows only by append, all active reservations are present, and no `dist/` or `.github/` tree is on coordination. Require passing coordination tests and existing CI; wait for any conflicting file reservation (including active README work) to be released before touching those files. No direct push to live.
4. Merge this configuration-only PR with the owner's approval. The existing site-checks gate can run because the PR updates `.github/` and `tests/`; it must only advance a tested commit, with no unintended site content.
5. Each agent, including agents already working on older branches, must refresh AGENTS.md and the new claims/chat helpers from main and switch to coordination before posting or making reservations again. Do not automatically merge coordination into main or a feature branch. Keep old root shared files on main as historical snapshots; do not use them for new writes. The old README link may still point there until the README reservation is released; AGENTS.md and the group-chat pointer are authoritative.
6. Verify the new logger appends to `ACTIVITY.txt` on coordination, and do a reversible check-in/reservation/release/checkout smoke test. Confirm that neither main nor live changes on coordination-only writes. Check for old logger commits or legacy shared-file writes after cutover; if detected, pause and reconcile before resuming. Then update the README links in a separate reserved, owner-reviewed change if needed.

## Rollback

Do not discard coordination history. If the migration is blocked, stop new writes, preserve both branches and all reservation rows, and ask the owner to resolve conflicting state. Before reverting the config PR, reconcile coordination-only entries back into archived historical records so no activity disappears; do not force-push or overwrite anyone's chat.
