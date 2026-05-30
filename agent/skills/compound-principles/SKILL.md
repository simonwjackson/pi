---
name: compound-principles
description: Compound architectural lessons from the current conversation back into the pi-bedrock-principals and pi-lattice-stack repos so the same wrong decisions stop recurring. Use when the user says "compound this", "update bedrock", "update lattice", "fold this lesson in", "harden bedrock/lattice", or after a session where a mistake was made and corrected and should not repeat. Also use at session end when architectural learnings exist that belong in cross-project or stack-level docs.
---

# Compound Principles

Take lessons from the current conversation (mistakes made, corrections applied, principles clarified) and write them into the canonical engineering docs in `pi-bedrock-principals` and/or `pi-lattice-stack`, then commit and push.

The goal: every avoided-the-wrong-decision moment in a session should make the next session strictly less likely to repeat it.

## Repos and paths

These are fixed. Do not search for them; do not clone alternates.

- **Bedrock** (cross-project, framework-agnostic): `/home/simonwjackson/code/github/simonwjackson/pi-bedrock-principals`
  - Pushes to `git@github.com:simonwjackson/pi-bedrock-principals.git`
  - Docs live in `docs/`:
    - `philosophy.md` — why / posture / mindset rules
    - `standards.md` — what to do / structural rules / verification
    - `style-guide.md` — how code reads / naming / formatting / shapes
- **Lattice** (stack-specific: TS + React + Effect + Tailwind + Vite + Biome + Bun + Fallow + Nix + direnv): `/home/simonwjackson/code/github/simonwjackson/pi-lattice-stack`
  - Pushes to `git@github.com:simonwjackson/pi-lattice-stack.git`
  - Docs live in `docs/`:
    - `layout.md` — aliases, imports, file/module naming, layering
    - `runtime.md` — Effect services/layers/atoms, schemas, RPC, state model
    - `tooling.md` — Biome, Bun, Vite, Nix flakes, direnv, test runners
    - `ui.md` — React component patterns, Storybook, Atomic Design
    - `visual.md` — Tailwind, theming, tokens, visual rules

## Routing rules (deterministic)

For each candidate lesson, pick exactly one target file using this table. Do not invent new files unless step 4 below applies.

| Lesson smells like… | Target |
|---|---|
| A principle that holds across stacks, languages, frameworks | `bedrock/docs/<philosophy\|standards\|style-guide>.md` |
| A mindset / why-rule (e.g. "completion reflex", "design-first") | `bedrock/docs/philosophy.md` |
| A what-to-do / structural rule with verification implications | `bedrock/docs/standards.md` |
| A how-code-reads rule (naming, file shape, formatting, type usage) | `bedrock/docs/style-guide.md` |
| Aliases, imports, file naming, layering within the stack | `lattice/docs/layout.md` |
| Effect (services, layers, atoms, schema, RPC, state ADTs) | `lattice/docs/runtime.md` |
| Biome / Bun / Vite / Nix / direnv / test runners / scripts | `lattice/docs/tooling.md` |
| React component patterns, Storybook, Atomic Design, component API | `lattice/docs/ui.md` |
| Tailwind, theming, design tokens, visual rules | `lattice/docs/visual.md` |

Disambiguation:

- **Bedrock vs Lattice**: if removing the stack (React/Effect/Tailwind/etc.) makes the rule meaningless, it belongs in Lattice. Otherwise Bedrock.
- **Cross-cutting lattice lessons**: pick the doc whose existing rules the new rule most extends. If genuinely split, file the larger half and leave a one-line pointer in the other.

## Process

### 1. Inventory candidate lessons

Read the conversation backwards from the end. Collect each distinct lesson where one of these happened:

- The user corrected an architectural choice you made.
- A decision was reversed after stating the wrong reason.
- A principle was clarified or sharpened.
- A new constraint was named that future sessions should respect.

Drop anything that is project-specific (belongs in that project's docs, not bedrock/lattice). Drop anything already covered verbatim by existing docs — re-read the candidate target file first to confirm.

Present the inventory as a numbered list. Each entry: one sentence stating the rule, target file, and a one-line rationale.

If zero candidates survive, stop and tell the user nothing compounds. Do not invent material.

### 2. Confirm scope with the user

Ask which numbered lessons to compound. Default is "all". The user may drop any.

### 3. Draft minimal edits

For each surviving lesson:

- Open the target file. Find the existing section whose voice and granularity match.
- Prefer **extending an existing bullet list or paragraph** over adding new sections.
- Match the existing voice: terse, imperative, no hedging, no "in general", no examples unless the surrounding doc uses them.
- Use the project's established domain language (the words already in the docs). Do not introduce synonyms.
- Keep each new rule to one or two sentences. If it needs more, it is the wrong size.

Show the user a unified diff per file (`git diff`) before any write.

### 4. New file (rare)

Only create a new doc file if the lesson is a genuinely new category that no existing file covers AND it would meaningfully grow over time. If you find yourself doing this more than once a quarter, the routing table needs to change instead — surface that to the user.

### 5. Approve

Get explicit user approval on the diff. The user may edit the proposed wording inline; re-show the final diff if they do.

### 6. Commit and push (deterministic)

Run these exactly. One commit per repo. Skip a repo if it has no changes.

Pre-flight (per repo):
1. `git -C <repo> status --porcelain` — must be empty except for the staged changes you just made. If unrelated dirty files exist, stop and tell the user.
2. `git -C <repo> rev-parse --abbrev-ref HEAD` — must equal `main`. If not, stop and ask.
3. `git -C <repo> fetch origin main` and confirm local is not behind origin/main. If behind, stop and tell the user to pull.

Commit:
- Stage only the touched doc files: `git -C <repo> add docs/<file>.md [...]`
- Commit subject (Conventional Commits, matches existing history):
  - Bedrock: `docs(<philosophy|standards|style-guide>): <imperative subject>`
  - Lattice: `docs(<layout|runtime|tooling|ui|visual>): <imperative subject>`
  - Multi-file in one repo: `docs: <imperative subject>` with a body listing files.
- Subject ≤72 chars, imperative mood, no "and also". Match the existing terse style.
- Body (optional, one paragraph) only if the rationale is non-obvious from the rule itself.

Push:
- `git -C <repo> push origin main`

Report back per repo: commit SHA, files changed, push result. Stop. Do not open PRs, tags, or releases.

## Guardrails

- **No silent writes.** Always show the diff and get approval first.
- **No new vocabulary.** If a lesson seems to need a new term, surface that — do not coin one and write it in.
- **No duplication.** Re-read the target file fully before adding. If the rule is already there in different words, edit in place to sharpen rather than appending a duplicate.
- **No project-specific bleed.** "We do X in pyxis" never belongs in bedrock or lattice. Tell the user to put it in that project's own docs.
- **One repo at a time** for commits and pushes — atomic per repo, not a single mixed commit.
- **Do not touch** `package.json`, `extensions/`, `skills/`, or any non-`docs/` files. This skill only edits docs.

## When NOT to use

- The lesson belongs to a single project — use that project's own docs (or `se-compound`).
- The conversation never reached a corrected decision — there is nothing to compound yet.
- The user wants to draft a new principle they have not lived yet. Bedrock and Lattice are for hard-won rules, not speculation.

## Example invocations

- "Compound this conversation's lessons."
- "Update bedrock with what we just figured out about state modeling."
- "Fold the Tailwind density rule into lattice."
- "Harden bedrock — we keep making this mistake."
