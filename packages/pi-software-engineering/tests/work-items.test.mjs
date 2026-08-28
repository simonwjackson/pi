import { test } from "node:test"
import { strict as assert } from "node:assert"
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  closeWorkItem,
  idTimestamp,
  listActive,
  listChildren,
  listEpics,
  listWorkItemIndex,
  mintId,
  openWorkItem,
  parseWorkMd,
  serializeWorkMd,
  slugify,
} from "../extensions/work-items.ts"

function mkRoot() {
  return mkdtempSync(join(tmpdir(), "work-items-"))
}

function exists(p) {
  try {
    statSync(p)
    return true
  } catch {
    return false
  }
}

test("ulid: unique, time-sortable, and round-trips its timestamp", () => {
  const t0 = Date.UTC(2026, 5, 2, 12, 0, 0)
  const a = mintId(t0)
  const b = mintId(t0 + 1)
  const c = mintId(t0 + 1000)
  assert.equal(a.length, 26)
  assert.equal(new Set([a, b, c]).size, 3)
  assert.deepEqual([c, a, b].sort(), [a, b, c]) // lexicographic == chronological
  assert.equal(idTimestamp(a).getTime(), t0)
})

test("ulid: 1000 mints at the same instant never collide", () => {
  const now = Date.now()
  const ids = new Set(Array.from({ length: 1000 }, () => mintId(now)))
  assert.equal(ids.size, 1000)
})

test("slugify: lowercases, dashes, trims, and caps length", () => {
  assert.equal(slugify("Extract shared source plugin helpers"), "extract-shared-source-plugin-helpers")
  assert.equal(slugify("  Weird!! Chars__here  "), "weird-chars-here")
})

test("work.md: serialize -> parse round-trips, terminal reason survives", () => {
  const meta = {
    id: mintId(),
    slug: "oauth-login",
    title: "OAuth login",
    origin: "brainstormed",
    status: "superseded",
    reason: "folded into 01ABC",
    parent: "01EPIC",
    created: new Date().toISOString(),
  }
  assert.deepEqual(parseWorkMd(serializeWorkMd(meta)), meta)
})

test("work.md: rejects unknown origin and status values", () => {
  const base = {
    id: mintId(),
    slug: "invalid-lifecycle",
    title: "Invalid lifecycle",
    origin: "planned",
    status: "active",
    reason: null,
    parent: null,
    created: new Date().toISOString(),
  }
  assert.throws(
    () => parseWorkMd(serializeWorkMd({ ...base, origin: "imported" })),
    /invalid origin 'imported'/,
  )
  assert.throws(
    () => parseWorkMd(serializeWorkMd({ ...base, status: "completed" })),
    /invalid status 'completed'/,
  )
})

test("open: graduates a folder with an active work.md", async () => {
  const root = mkRoot()
  try {
    const { meta, dir } = await openWorkItem(root, {
      title: "Extract shared source plugin helpers",
      origin: "parked",
    })
    assert.ok(dir.endsWith(`${meta.id}-extract-shared-source-plugin-helpers`))
    const parsed = parseWorkMd(readFileSync(join(dir, "work.md"), "utf8"))
    assert.equal(parsed.status, "active")
    assert.equal(parsed.origin, "parked")
    assert.equal(parsed.reason, null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("listActive: returns active items, excludes .archive and folders without work.md", async () => {
  const root = mkRoot()
  try {
    await openWorkItem(root, { title: "First thing", origin: "planned", now: 1 })
    await openWorkItem(root, { title: "Second thing", origin: "debugged", now: 2 })
    mkdirSync(join(root, "work", "items", "active", "not-a-work-item"), { recursive: true })
    const active = await listActive(root)
    assert.deepEqual(
      active.map((m) => m.title),
      ["First thing", "Second thing"],
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("listActive: surfaces malformed work.md instead of silently hiding active work", async () => {
  const root = mkRoot()
  try {
    const dir = join(root, "work", "items", "active", "broken-item")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, "work.md"), "---\nid: broken\n---\n")

    await assert.rejects(
      () => listActive(root),
      /broken-item\/work\.md: work\.md: missing required field 'origin'/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("listActive: rejects invalid lifecycle enums in work.md", async () => {
  const root = mkRoot()
  try {
    const dir = join(root, "work", "items", "active", "invalid-status")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, "work.md"), [
      "---",
      "id: 01INVALID",
      "slug: invalid-status",
      "title: Invalid status",
      "origin: planned",
      "status: completed",
      "reason: ",
      "parent: ",
      "created: 2026-07-15T00:00:00.000Z",
      "---",
      "",
    ].join("\n"))

    await assert.rejects(
      () => listActive(root),
      /invalid-status\/work\.md: work\.md: invalid status 'completed'/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("work-item index: reads legacy spines without lifecycle-only fields", async () => {
  const root = mkRoot()
  try {
    const base = join(root, "work", "items", "active")
    const epicDir = join(base, "01EPIC-multi-user")
    const childDir = join(base, "01CHILD-current-user")
    const markdownDir = join(base, "01MARKDOWN-legacy")
    mkdirSync(epicDir, { recursive: true })
    mkdirSync(childDir, { recursive: true })
    mkdirSync(markdownDir, { recursive: true })
    writeFileSync(join(epicDir, "work.md"), [
      "---",
      "id: 01EPIC",
      "title: Multi-user support",
      "status: active",
      "source: direct-prompt",
      "---",
      "",
    ].join("\n"))
    writeFileSync(join(childDir, "work.md"), [
      "---",
      "id: 01CHILD",
      "title: \"Resolve current user\"",
      "status: \"completed\"",
      "parent-id: \"01EPIC\"",
      "---",
      "",
    ].join("\n"))
    writeFileSync(join(markdownDir, "work.md"), [
      "# Legacy markdown spine",
      "",
      "This predates structured Id and Status fields.",
      "",
    ].join("\n"))

    const indexed = await listWorkItemIndex(root)
    const groups = await listEpics(root)

    assert.deepEqual(indexed.map((item) => item.id), ["01CHILD", "01EPIC", "01MARKDOWN"])
    assert.equal(groups[0].epic?.title, "Multi-user support")
    assert.equal(groups[0].children[0].title, "Resolve current user")
    assert.equal(indexed.find((item) => item.id === "01MARKDOWN")?.status, "unknown")
    assert.equal(groups[0].children[0].status, "completed")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("listEpics: groups child work-items under their referenced epic", async () => {
  const root = mkRoot()
  try {
    const { meta: epic } = await openWorkItem(root, {
      title: "Multi-user support",
      origin: "planned",
      now: 1,
    })
    await openWorkItem(root, {
      title: "Resolve current user",
      origin: "planned",
      parent: epic.id,
      now: 2,
    })
    await openWorkItem(root, {
      title: "Persist per-user favorites",
      origin: "planned",
      parent: epic.id,
      now: 3,
    })
    await openWorkItem(root, { title: "Unrelated work", origin: "debugged", now: 4 })

    const groups = await listEpics(root)

    assert.equal(groups.length, 1)
    assert.equal(groups[0].parentId, epic.id)
    assert.equal(groups[0].epic?.title, "Multi-user support")
    assert.deepEqual(
      groups[0].children.map((child) => child.title),
      ["Resolve current user", "Persist per-user favorites"],
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("listChildren: returns only direct children of one epic", async () => {
  const root = mkRoot()
  try {
    const { meta: firstEpic } = await openWorkItem(root, {
      title: "First epic",
      origin: "planned",
      now: 1,
    })
    const { meta: secondEpic } = await openWorkItem(root, {
      title: "Second epic",
      origin: "planned",
      now: 2,
    })
    await openWorkItem(root, {
      title: "First child",
      origin: "planned",
      parent: firstEpic.id,
      now: 3,
    })
    await openWorkItem(root, {
      title: "Second child",
      origin: "planned",
      parent: secondEpic.id,
      now: 4,
    })

    const children = await listChildren(root, firstEpic.id)

    assert.deepEqual(children.map((child) => child.title), ["First child"])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("listEpics: preserves dangling parent groups so broken epic links are visible", async () => {
  const root = mkRoot()
  try {
    await openWorkItem(root, {
      title: "Orphaned child",
      origin: "planned",
      parent: "01MISSINGEPIC",
      now: 1,
    })

    const groups = await listEpics(root)

    assert.equal(groups.length, 1)
    assert.equal(groups[0].parentId, "01MISSINGEPIC")
    assert.equal(groups[0].epic, null)
    assert.equal(groups[0].children[0].title, "Orphaned child")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("close: flips status+reason, moves to .archive, drops from active list", async () => {
  const root = mkRoot()
  try {
    const { meta } = await openWorkItem(root, { title: "Shippable feature", origin: "brainstormed" })
    const archived = await closeWorkItem(root, meta.id, { status: "shipped", reason: "merged to main" })
    assert.equal((await listActive(root)).length, 0)
    assert.equal(exists(join(root, "work", "items", "active", `${meta.id}-shippable-feature`)), false)
    const archivedMeta = parseWorkMd(readFileSync(join(archived, "work.md"), "utf8"))
    assert.equal(archivedMeta.status, "shipped")
    assert.equal(archivedMeta.reason, "merged to main")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("close: refuses a blank terminal reason", async () => {
  const root = mkRoot()
  try {
    const { meta } = await openWorkItem(root, { title: "Needs a reason", origin: "parked" })
    await assert.rejects(
      () => closeWorkItem(root, meta.id, { status: "dropped", reason: "  " }),
      /reason is mandatory/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("id is retired: archived ids remain discoverable so they are never reused", async () => {
  const root = mkRoot()
  try {
    const { meta } = await openWorkItem(root, { title: "Old work", origin: "parked" })
    await closeWorkItem(root, meta.id, { status: "dropped", reason: "obsolete" })
    const archived = readdirSync(join(root, "work", "items", ".archive"))
    assert.ok(archived.some((e) => e.startsWith(`${meta.id}-`)))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
