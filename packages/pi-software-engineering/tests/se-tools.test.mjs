import { test } from "node:test"
import { strict as assert } from "node:assert"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const ROOT = resolve(import.meta.dirname, "..")

test("se-tools/index.ts wires up registerSeTools", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/index.ts"), "utf8")
  assert.match(src, /export function registerSeTools/)
  assert.match(src, /registerCleanGoneTool/)
  assert.match(src, /registerSessionTools/)
  assert.match(src, /registerDeviceRebuildTool/)
  assert.match(src, /registerWorkItemTools/)
})

test("work_item_list exposes explicit active, epic, and children views", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-work-items.ts"), "utf8")
  assert.match(src, /name:\s*"work_item_list"/)
  assert.match(src, /Type\.Literal\("active"\)/)
  assert.match(src, /Type\.Literal\("epics"\)/)
  assert.match(src, /Type\.Literal\("children"\)/)
  assert.match(src, /parent:\s*WorkItemIdSchema/)
  assert.equal((src.match(/additionalProperties:\s*false/g) ?? []).length, 3)
  assert.match(src, /listChildren/)
  assert.match(src, /listEpics/)
})

test("work_item_list returns epic groups through its registered execute contract", async () => {
  const buildRoot = mkdtempSync(join(tmpdir(), "se-work-item-tool-"))
  const repoRoot = mkdtempSync(join(tmpdir(), "se-work-item-repo-"))
  try {
    const typeboxDir = join(buildRoot, "node_modules", "@sinclair", "typebox")
    mkdirSync(typeboxDir, { recursive: true })
    writeFileSync(join(typeboxDir, "package.json"), JSON.stringify({ type: "module" }))
    writeFileSync(
      join(typeboxDir, "index.js"),
      "export const Type = new Proxy({}, { get: () => (...args) => ({ args }) })\n",
    )

    const bundlePath = join(buildRoot, "se-work-items.mjs")
    const build = Bun.spawnSync([
      process.execPath,
      "build",
      "extensions/se-tools/se-work-items.ts",
      "--target=bun",
      "--external=@sinclair/typebox",
      `--outfile=${bundlePath}`,
    ], { cwd: ROOT })
    assert.equal(build.exitCode, 0, build.stderr.toString())
    const module = await import(pathToFileURL(bundlePath).href)
    const tools = []
    module.registerWorkItemTools({ registerTool: (tool) => tools.push(tool) }, ROOT)
    const list = tools.find((tool) => tool.name === "work_item_list")
    assert.ok(list)

    const { openWorkItem } = await import("../extensions/work-items.ts")
    const { meta: epic } = await openWorkItem(repoRoot, {
      title: "Multi-user support",
      origin: "planned",
      now: 1,
    })
    await openWorkItem(repoRoot, {
      title: "Resolve current user",
      origin: "planned",
      parent: epic.id,
      now: 2,
    })

    const result = await list.execute(
      "list-epics",
      { view: "epics" },
      undefined,
      undefined,
      { cwd: repoRoot },
    )

    assert.equal(result.details.count, 1)
    assert.equal(result.details.groups[0].epic.title, "Multi-user support")
    assert.equal(result.details.groups[0].children[0].title, "Resolve current user")
    assert.match(result.content[0].text, /Multi-user support/)
    assert.match(result.content[0].text, /Resolve current user/)

    const active = await list.execute(
      "list-active",
      {},
      undefined,
      undefined,
      { cwd: repoRoot },
    )
    assert.equal(active.details.view, "active")
    assert.equal(active.details.count, 2)
    assert.match(active.content[0].text, /Multi-user support/)

    const children = await list.execute(
      "list-children",
      { view: "children", parent: epic.id },
      undefined,
      undefined,
      { cwd: repoRoot },
    )
    assert.equal(children.details.view, "children")
    assert.equal(children.details.parent, epic.id)
    assert.equal(children.details.count, 1)
    assert.match(children.content[0].text, /Resolve current user/)

    const brokenDir = join(repoRoot, "work", "items", "active", "broken-item")
    mkdirSync(brokenDir, { recursive: true })
    writeFileSync(join(brokenDir, "work.md"), "---\nid: broken\n---\n")
    const error = await list.execute(
      "list-broken",
      { view: "active" },
      undefined,
      undefined,
      { cwd: repoRoot },
    )
    assert.equal(error.isError, true)
    assert.match(error.content[0].text, /work_item_list: .*broken-item\/work\.md/)
  } finally {
    rmSync(buildRoot, { recursive: true, force: true })
    rmSync(repoRoot, { recursive: true, force: true })
  }
})

test("se-clean-gone tool wraps the existing skill script", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-clean-gone.ts"), "utf8")
  assert.match(src, /name:\s*"se_clean_gone"/)
  assert.match(src, /skills\/se-clean-gone-branches\/scripts\/clean-gone/)
  // dryRun defaults to true
  assert.match(src, /dryRun !== false/)
})

test("se-clean-gone TypeBox parameters cover dryRun and includeWorktrees", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-clean-gone.ts"), "utf8")
  assert.match(src, /dryRun:\s*Type\.Optional\(\s*Type\.Boolean/)
  assert.match(src, /includeWorktrees:\s*Type\.Optional\(\s*Type\.Boolean/)
})

test("se-sessions registers the three documented tools", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-sessions.ts"), "utf8")
  for (const t of ["se_session_list", "se_session_skeleton", "se_session_errors"]) {
    assert.match(src, new RegExp(`name:\\s*"${t}"`), `missing tool ${t}`)
  }
})

test("device_nixos_rebuild registers as a typed PI tool", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-device-rebuild.ts"), "utf8")
  assert.match(src, /name:\s*"device_nixos_rebuild"/)
  assert.match(src, /pi\.registerTool/)
  assert.match(src, /device:\s*Type\.Union\(\[Type\.Literal\("bandai"\)\]/)
  assert.match(src, /action:\s*Type\.Optional/)
  assert.match(src, /dryRun:\s*Type\.Optional/)
})

test("device_nixos_rebuild encodes bandai Thor rebuild defaults", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-device-rebuild.ts"), "utf8")
  assert.match(src, /flakeAttr:\s*"\.\#korri-thor-kiosk"/)
  assert.match(src, /buildHost:\s*"fuji"/)
  assert.match(src, /targetHost:\s*"bandai-guest-ip"/)
  assert.match(src, /sshConfig:\s*"\/tmp\/bandai-deploy\/ssh_config_ip"/)
  assert.match(src, /nixos-rebuild/)
})

test("device_nixos_rebuild activates the target via remote sudo on switch", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-device-rebuild.ts"), "utf8")
  // switch must pass --target-host and --sudo so the unprivileged deploy user
  // can run the root-only activation (profile set + switch-to-configuration).
  assert.match(src, /if \(action === "switch"\)[\s\S]*?"--target-host"[\s\S]*?"--sudo"/)
})

test("se_session_list TypeBox parameters cover repo, since, platform", () => {
  const src = readFileSync(resolve(ROOT, "extensions/se-tools/se-sessions.ts"), "utf8")
  assert.match(src, /repo:\s*Type\.String/)
  assert.match(src, /since:\s*Type\.Optional\(\s*Type\.Integer/)
  assert.match(src, /Type\.Literal\("claude"\)/)
  assert.match(src, /Type\.Literal\("codex"\)/)
  assert.match(src, /Type\.Literal\("cursor"\)/)
})

test("tool wrappers reference existing skill scripts on disk", () => {
  const skillScripts = [
    "skills/se-clean-gone-branches/scripts/clean-gone",
    "skills/se-session-inventory/scripts/discover-sessions.sh",
    "skills/se-session-extract/scripts/extract-skeleton.py",
    "skills/se-session-extract/scripts/extract-errors.py",
  ]
  for (const rel of skillScripts) {
    assert.ok(existsSync(resolve(ROOT, rel)), `expected script on disk: ${rel}`)
  }
})

test("software-engineering.ts calls registerSeTools from the extension entry point", () => {
  const src = readFileSync(resolve(ROOT, "extensions/software-engineering.ts"), "utf8")
  assert.match(src, /import \{ registerSeTools \} from "\.\/se-tools\/index\.ts"/)
  assert.match(src, /registerSeTools\(pi, PACKAGE_ROOT\)/)
})

test("wrapped skills' SKILL.md prose mentions the registered tool name", () => {
  for (const [path, tool] of [
    ["skills/se-clean-gone-branches/SKILL.md", "se_clean_gone"],
    ["skills/se-session-inventory/SKILL.md", "se_session_list"],
    ["skills/se-session-extract/SKILL.md", "se_session_skeleton"],
  ]) {
    const src = readFileSync(resolve(ROOT, path), "utf8")
    assert.match(src, new RegExp(tool), `${path} should mention ${tool}`)
  }
})

test("scripts stay on disk as fallback (not deleted by the wrapping)", () => {
  // Reinforce the contract: lifting to a tool keeps the script as fallback.
  for (const rel of [
    "skills/se-clean-gone-branches/scripts/clean-gone",
    "skills/se-session-inventory/scripts/discover-sessions.sh",
    "skills/se-session-extract/scripts/extract-skeleton.py",
  ]) {
    assert.ok(existsSync(resolve(ROOT, rel)), `script must stay on disk: ${rel}`)
  }
})
