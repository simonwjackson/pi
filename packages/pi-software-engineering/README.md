# pi-software-engineering

Software Engineering workflows, skills, reviewer personas, and subagent support for the Pi coding agent.

## Install

```bash
pi install git:github.com/simonwjackson/pi-software-engineering
```

This package includes:

- SE workflow skills under `skills/`
- SE reviewer/research subagents under `agents/`
- selected engineering skills adapted from Matt Pocock's `skills` project
- `pi-subagents` as a bundled dependency from https://github.com/nicobailon/pi-subagents
- `jiti` as the bundled TypeScript runner for background subagents; no global installation is required
- a small extension that exposes packaged SE agents to `pi-subagents` through managed symlinks in `~/.pi/agent/agents`
- an `se-review` extension that registers the `se_review_finding` tool for structured review-finding emission
- session-log-backed SE state (`se:phase`, `se:worktree`, `se:test-state`, `se:review-finding`, `se:backlog`, ...) so runtime state survives `/compact`, `/fork`, and worktree changes
- backlog tools (`backlog_add`, `backlog_list`, `backlog_promote`, `backlog_remove`, `backlog_export`) backed by the session log and synced to `work/items/parking-lot/` for cross-session parked work
- an active work-item query tool (`work_item_list`) backed by `work/items/active/`; it returns flat items, one epic's children, or epic groups derived from `work.md` parent references
- an `se_read_residuals` tool that reads the unresolved review-finding set for downstream skills (`se-work` shipping workflow, `se-resolve-pr-feedback`)
- automatic test-runner observation: bash invocations that match the runner table (`npm test`, `pytest`, `cargo test`, `bun test`, `mise run test*`, `bin/rails test`, `go test`, `rspec`, `jest`, `vitest`, `node --test`, ...) populate `se:test-state` so downstream guardrails can refuse RED-state commits

Decision records for retired surfaces live under `decisions/`. The SE state
substrate and entry-type catalogue are documented in `docs/SE-STATE.md`.

![pi-software-engineering gallery card](docs/gallery/card.png)

## Power-user skills

Three skills are `/skill:name`-only and intentionally hidden from auto-invocation to keep the system prompt small:

- `/skill:se-compound-refresh` — sweep stale docs under `docs/solutions/`
- `/skill:se-session-extract` — extract a single session file (used by session-research agents)
- `/skill:se-session-inventory` — enumerate session files across platforms (used by session-research agents)

## Development

The package is intentionally broad. Add future Software Engineering workflows, review personas, research agents, and automation here rather than scattering `se-*` resources directly under `~/.pi/agent`.

Package agents are canonical in `agents/`. Package skills are canonical in `skills/`.

### Cheap judge model (optional)

Several SE skills (`se-code-review` Tier 2 personas, `se-doc-review`,
`se-optimize`, `se-product-pulse`) do work that doesn't need the user's
primary frontier model: scoring rubrics, checking against a fixed
template, summarising long inputs against a short prompt. The package
registers an optional `se-judge` provider for those calls when configured.

Opt in via environment variables:

| Variable | Purpose | Default |
|---|---|---|
| `SE_JUDGE_MODEL` | **Required.** Model id at the underlying provider. | unset — provider not registered |
| `SE_JUDGE_API` | One of `openai-chat-completions`, `openai-responses`, `anthropic-messages`. | `openai-chat-completions` |
| `SE_JUDGE_BASE_URL` | Provider base URL. Required for non-default APIs. | unset |
| `SE_JUDGE_API_KEY` | API key string or `$ENV_NAME` reference. | unset |
| `SE_JUDGE_CONTEXT_WINDOW` | Override declared context window. | 128000 |
| `SE_JUDGE_MAX_TOKENS` | Override declared max output tokens. | 4096 |

When `SE_JUDGE_MODEL` is unset, the provider is not registered and SE
skills fall through to the user's primary model. Skills that route
through `se-judge` (currently `se-code-review`) do so as a deliberate
intent expressed in their prose, not by changing the default model.

### Per-repo SE resources

The `software-engineering` extension auto-discovers project-specific SE
resources from the working directory on every `session_start` and `/reload`:

| Layout | Resource kind |
|---|---|
| `.software-engineering/skills/` | skills |
| `docs/playbooks/` | skills |
| `agents/` | skills |
| `.software-engineering/prompts/` | prompt templates |
| `.software-engineering/themes/` | themes |

Missing directories are skipped silently. Add any subset to a repo and they
are loaded without touching `settings.json`.

### Subagent fan-out commands

| Command | Dispatches | Default agents |
|---|---|---|
| `/se-review [persona-filter]` | `se-code-review` Tier 2 | coherence, correctness, security, testing, maintainability, reliability, performance, scope-guardian |
| `/se-doc-review [persona-filter]` | `se-doc-review` | adversarial-document, coherence, scope-guardian, feasibility |
| `/se-research <topic>` | research fan-out | best-practices, framework-docs, web, repo-research |

Each command parses an optional comma-separated persona filter (default:
full set), builds a structured `pi.sendUserMessage` prompt that names the
persona set explicitly, and hands control to the existing skill prose for
dispatch and synthesis via `pi-subagents`. Default persona sets are
centralised in `extensions/se-subagent/personas.ts` so updating the
default is one edit.

When `pi-subagents` is filtered out via settings, the commands notify the
user and recommend invoking the underlying skill directly instead of
erroring.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `alt+s` | Show next review residual (`/se-residuals` triage UI is planned) |
| `alt+r` | Summarise the last review run by severity counts |
| `alt+w` | Show current worktree binding |

The `alt+*` prefix is used to avoid collisions with Pi built-in shortcuts (`ctrl+g`, `ctrl+r`, `ctrl+w` are reserved for session and editor controls).

All three degrade gracefully — if there's nothing to act on (no review,
no worktree, no residuals), the shortcut notifies the user instead of
erroring.

### CLI flags

| Flag | Effect |
|---|---|
| `--se-review-tier=<1\|2>` | Force SE review tier; overrides `/se-work`'s prose-based selection |
| `--se-skip-worktree` | Force `/se-work` to stay in the current checkout instead of using worktree isolation |
| `--se-no-pr` | Compatibility flag: `/se-work` is local-only by default unless push/PR is explicit |

Flag values are readable via `pi.getFlag(name)` inside the extension and
through downstream skill prose.

### Theme: `se-review`

A theme tuned for review/finding readability ships under `themes/se-review.json`:

- Severity-colored headings (red → high, orange → medium, blue → low).
- Strong `toolDiffAdded` / `toolDiffRemoved` contrast for review patches.
- Distinctive `mdCode` / `mdLink` colors for `file:line` references.
- Soft `customMessageBg` so structured findings stand apart from prose.

Select it via `/settings` or `"theme": "se-review"` in `~/.pi/agent/settings.json`.

### Prompt templates

Three `/se-*` prompt templates ship under `prompts/`:

| Template | Pairs with | Purpose |
|---|---|---|
| `/se-debug-repro <symptom>` | `se-debug` | Reinforces no-edits-before-diagnosis; cues the `se_capture_repro` tool |
| `/se-pr-body <pr-title-or-branch>` | `se-work` shipping | PR body skeleton with SE conventions |
| `/se-residual-ticket <finding>` | `se-code-review`, `se-doc-review` | Turn a residual finding into a tracker-ready issue body |

All three accept an optional argument via `$@` and degrade gracefully when invoked with no argument.

### Test-runner observation

The `software-engineering` extension observes every `bash` tool result and
writes a `se:test-state` entry whenever the command matches a test-runner
prefix. Default runner table:

| Runner | Prefixes |
|---|---|
| npm | `npm test`, `npm run test*` |
| pnpm / yarn | `pnpm test`, `pnpm run test*`, `yarn test`, `yarn run test*` |
| bun | `bun test`, `bun run test*` |
| pytest | `pytest`, `python -m pytest`, `python3 -m pytest` |
| mise | `mise run test*`, `mise run ci` |
| cargo / go | `cargo test`, `go test` |
| Ruby | `rspec`, `bundle exec rspec`, `bin/rails test`, `rails test`, `bundle exec rails test` |
| jest / vitest | `jest`, `npx jest`, `vitest`, `npx vitest` |
| node | `node --test` |

Matching is prefix-based with delimiter tolerance: `npm run test:integration`,
`cargo test --release`, and `CI=1 time -p npm test` all classify correctly.

Commands are recorded verbatim except for obvious secret tokens: `KEY=value`,
`SECRET=value`, `TOKEN=value`, `BEARER=value`, `--password value`,
`--token value`, and 32+-char base64-looking values are replaced with
`<redacted>`.

Observation only. Refusal lives in the `tool_call` guardrails (see backlog
tasks 012 and 013). The producer is independently shippable so the
guardrails always have signal when they land.

### Tool wrappers for scripty skills

Scripty SE skills — those whose mechanical work lives in `skills/<name>/scripts/` — should expose their work as a registered Pi tool. The script stays on disk as a fallback when Pi is not the harness or the tool is filtered via settings; the tool surface gives the LLM a typed menu so it picks the action by name instead of templating bash.

Lifted today:

| Tool | Wraps | Skill |
|---|---|---|
| `se_clean_gone` | `clean-gone` | `se-clean-gone-branches` |
| `se_session_list` | `discover-sessions.sh` | `se-session-inventory` |
| `se_session_skeleton` | `extract-skeleton.py` | `se-session-extract` |
| `se_session_errors` | `extract-errors.py` | `se-session-extract` |
| `pulse_report` | _(no script; save step)_ | `se-product-pulse` |
| `pr_comments_list` | `get-pr-comments` | `se-resolve-pr-feedback` |
| `pr_thread_get` | `get-thread-for-comment` | `se-resolve-pr-feedback` |
| `pr_thread_reply` | `reply-to-pr-thread` | `se-resolve-pr-feedback` |
| `pr_thread_resolve` | `resolve-pr-thread` | `se-resolve-pr-feedback` |
| `capture_demo` | `capture-demo.py` (9 subcommands) | `se-demo-reel` |
| `gemini_image_generate` | `generate_image.py` | `se-gemini-imagegen` |
| `gemini_image_edit` | `edit_image.py` | `se-gemini-imagegen` |
| `gemini_image_compose` | `compose_images.py` | `se-gemini-imagegen` |

Deliberately skipped (see `decisions/2026-05-30-skip-test-browser-and-test-xcode-tool-wrappers.md`):

- `test_browser` — `se-test-browser` has no SE-owned script; the skill invokes `agent-browser` CLI directly.
- `test_xcode` — `se-test-xcode` has no SE-owned script; the skill invokes XcodeBuildMCP MCP tools directly.

**Contributor conventions:**

- One wrapper file per skill domain under `extensions/se-tools/se-<skill>.ts`. Wire each via `registerSeTools()` in `extensions/se-tools/index.ts`.
- Tools declare a TypeBox `parameters` schema. Validate required fields at the harness boundary; let the script validate its own per-mode flags.
- Each tool's `promptGuidelines` should name the tool explicitly in every bullet (e.g. "Call `se_clean_gone` when ...").
- Wrappers surface stderr via `isError: true` rather than throwing.
- Scripts stay on disk after wrapping. Tests assert this (`scripts stay on disk as fallback`).
- When a script emits JSON, return the parsed shape in `details` so renderers can consume it without re-parsing the text content.

### Skill frontmatter conventions

Every `skills/<name>/SKILL.md` should declare:

- `name:` — the skill identifier; conventionally matches the directory name.
- `description:` — what the skill does and **when** to use it. ≤1024 chars. Specificity directly controls auto-invocation accuracy.
- `compatibility:` — comma-separated external tools the skill expects to be on PATH (e.g. `gh, npm, git`), or `none` for pure-prose skills. Lets Pi surface a missing-dependency warning instead of failing mid-run.
- `argument-hint:` — the autocomplete hint shown when the skill is invoked as `/skill:name`. Use `""` (empty string) when the skill takes no arguments — declaring it explicitly makes the no-arg case discoverable.
- `allowed-tools:` *(optional, experimental)* — space-delimited list of tool names the skill is allowed to use (e.g. `bash`, `read bash`). Apply when a skill's tool surface is narrow; prefer slightly looser declarations to avoid blocking real work.
- `disable-model-invocation: true` *(optional)* — hide from system-prompt auto-invocation while keeping `/skill:name` available. Use for power-user skills that should not be automatically reached for.

New skills should follow these conventions before merge.

## Attribution

The `se-prototype`, `se-zoom-out`, `se-architecture-improvement`, and `se-challenge-plan` skills are adapted from Matt Pocock's MIT-licensed engineering skills: https://github.com/mattpocock/skills.
