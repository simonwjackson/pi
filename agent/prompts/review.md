---
description: Open one guided hunk review tab (via herdr) for a changeset, with plain-language inline notes
---
Open a single interactive review session for the user using **hunk** (terminal diff viewer) inside one **herdr** (terminal multiplexer) tab, then annotate it with plain-language notes so the user can synthesize the architecture quickly.

**One tab, one session, always.** The whole changeset is reviewed as one combined range diff (`hunk diff <base>..<tip>`), never as per-commit tabs. Commit boundaries are narrative for the notes, not separate views.

Argument handling (`$ARGUMENTS`):
- A range (`a..b`): review exactly that range.
- One or more shas/refs: review `<oldest>^..<newest>`; a single commit may use `hunk show <sha>` instead.
- Empty: review the commits the current session created this conversation (`<first-session-commit>^..HEAD`); if none, review `HEAD`.
- May also contain focus hints (e.g. "just the flake changes", "architecture only").

Before starting, read the bundled hunk skill for the session CLI reference: `hunk skill path` → read that file.

**Order matters: prepare the full note batch first, open the tab last.** The tab must not appear until the moment notes can be applied to it — the user should never see an unannotated review session. All planning, curation, and note-writing happens against `git show` / `git diff` output, not a live session.

## Phase 1 — Prepare (no tab yet)

1. **Ensure notes are visible.** `~/.config/hunk/config.toml` must contain `agent_notes = true` (hunk defaults to false — without this the user sees nothing).
2. **Plan the range and curation.** The goal is understanding architecture and interfaces, not reviewing every line. Exclude noise via pathspec after `--`: lockfiles (`':(exclude)**/bun.lock'`), generated code, and for vendoring-scale imports limit to the files that define structure (build/manifest files, module boundaries, public interfaces, anything named like a bridge/contract/entry point). Say what you filtered out and why.
3. **Write one merged note batch** as JSON saved to `/tmp/hunk-notes-<name>.json` (it survives session restarts; re-apply from file if the session is recreated). Line numbers come from the **tip** state of each file (`git show <tip>:<path> | grep -n ...`) — never guess, and never use per-commit line numbers that a later commit in the range may have shifted:
   - Format: `{"comments":[{"filePath":"...","newLine":N,"summary":"...","rationale":"..."}]}`
   - `newLine` is a line number on the new/after side of the combined diff.
4. **Note style — plain language, synthesis-first:**
   - `summary`: one plain sentence a non-specialist gets instantly ("The app opens into the web screen now", "The root file is just a table of contents").
   - `rationale`: 2–3 sentences of why it matters and what it connects to. No unexplained jargon; project-specific names are fine, tooling/theory jargon is not.
   - Annotate only what the user wouldn't spot themselves: entry points, boundaries, contracts, accepted warts, open decisions. A handful of notes per theme, not one per hunk.
   - Order the batch so reading the notes front-to-back tells one coherent story about the changeset (e.g. contract → one side → other side → recorded decisions).

## Phase 2 — Open and annotate (only after the note file exists)

5. **One herdr tab.** Find the current workspace via `herdr pane list` (the focused pane). Then:
   - `herdr tab create --workspace <ws> --cwd <repo> --label "review: <short-name>" --no-focus` → capture `pane_id` from the JSON.
   - `herdr pane run <pane_id> "exec hunk diff <base>..<tip> [-- <pathspec...>]"`
   - **Always `exec`** so quitting hunk closes the pane and tab instead of dropping to a shell.
6. **Verify the session registered, then apply immediately.** `hunk session list --json` should show it (there is a daemon-startup race; if missing, quit that pane's hunk with `herdr pane send-keys <pane_id> q` and re-run it). Match the session by its Title containing the range. Then:
   - `hunk session comment apply <session-id> --stdin < /tmp/hunk-notes-<name>.json`
   - To replace notes: `hunk session comment clear <session-id> --yes` first.
7. **Set the entry point.** Navigate to the note that starts the story: `hunk session navigate <id> --file <path> --new-line <n>`.
8. **Verify visually.** `herdr pane read <pane_id> --source visible --format text` and confirm an "Agent note" box actually renders. `hunk session get <id>` must say "Agent notes visible: yes".

## Summary to the user

End with: the tab name, the reading order the notes follow, the one-paragraph story they tell, and a reminder that quitting hunk (`q`) closes the tab. Note that the batch file allows instant recreation if the tab is closed. Offer to steer their view (`hunk session navigate --next-comment`) or go deeper on any file.
