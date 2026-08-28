/**
 * Work-item lifecycle: colocated `work/items/active/<id>-<slug>/` folders keyed by a
 * time-sortable ULID. Implements decisions/2026-06-02-colocated-work-item-layout.md.
 *
 * Coordination-free by construction: ids are minted, never counted, so
 * concurrent worktrees never collide. No `.next-id`, no max-scan. The repo
 * `root` is always passed in, so this module is product-agnostic — it works
 * against any repo, not just this one.
 */

import { spawnSync } from "node:child_process"
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises"
import { basename, join } from "node:path"

// ---------------------------------------------------------------------------
// ULID (Crockford base32, 48-bit ms timestamp + 80-bit randomness = 26 chars).
// Lexicographic order == chronological order, with no central coordination.
// ---------------------------------------------------------------------------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ" // no I L O U

function encodeTime(ms: number, len: number): string {
  let out = ""
  for (let i = len - 1; i >= 0; i--) {
    const mod = ms % 32
    out = CROCKFORD[mod] + out
    ms = (ms - mod) / 32
  }
  return out
}

function encodeRandom(len: number): string {
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  let out = ""
  for (let i = 0; i < len; i++) out += CROCKFORD[bytes[i] % 32]
  return out
}

/** Mint a fresh ULID. `now` is injectable so tests are deterministic. */
export function mintId(now: number = Date.now()): string {
  return encodeTime(now, 10) + encodeRandom(16)
}

/** Recover the creation timestamp encoded in a ULID's time prefix. */
export function idTimestamp(id: string): Date {
  let ms = 0
  for (const ch of id.slice(0, 10)) ms = ms * 32 + CROCKFORD.indexOf(ch)
  return new Date(ms)
}

// ---------------------------------------------------------------------------
// work.md — the per-folder metadata spine. Flat front-matter; one source of
// truth for status/origin/parent so it never drifts into content files.
// ---------------------------------------------------------------------------

export const ORIGINS = ["parked", "ideated", "brainstormed", "planned", "debugged"] as const
export const STATUSES = ["active", "shipped", "dropped", "superseded"] as const

export type Origin = (typeof ORIGINS)[number]
export type Status = (typeof STATUSES)[number]

export interface WorkItemMeta {
  id: string
  slug: string
  title: string
  origin: Origin
  status: Status
  reason: string | null
  parent: string | null
  created: string
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "")
}

export function serializeWorkMd(meta: WorkItemMeta): string {
  const line = (k: string, v: string | null) => `${k}: ${v ?? ""}`
  return [
    "---",
    line("id", meta.id),
    line("slug", meta.slug),
    line("title", meta.title),
    line("origin", meta.origin),
    line("status", meta.status),
    line("reason", meta.reason),
    line("parent", meta.parent),
    line("created", meta.created),
    "---",
    "",
    `# ${meta.title}`,
    "",
  ].join("\n")
}

function parseFrontmatterFields(text: string): Record<string, string> {
  const m = text.match(/^---\n([\s\S]*?)\n---/)
  if (!m) throw new Error("work.md: missing front-matter block")
  const fields: Record<string, string> = {}
  for (const raw of m[1].split("\n")) {
    const idx = raw.indexOf(":")
    if (idx === -1) continue
    fields[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim()
  }
  return fields
}

function requiredField(fields: Record<string, string>, key: string): string {
  if (!fields[key]) throw new Error(`work.md: missing required field '${key}'`)
  return fields[key]
}

export function parseWorkMd(text: string): WorkItemMeta {
  const fields = parseFrontmatterFields(text)
  const req = (key: string) => requiredField(fields, key)
  const origin = req("origin")
  const status = req("status")
  if (!ORIGINS.includes(origin as Origin)) {
    throw new Error(`work.md: invalid origin '${origin}'`)
  }
  if (!STATUSES.includes(status as Status)) {
    throw new Error(`work.md: invalid status '${status}'`)
  }
  return {
    id: req("id"),
    slug: req("slug"),
    title: req("title"),
    origin: origin as Origin,
    status: status as Status,
    reason: fields.reason ? fields.reason : null,
    parent: fields.parent ? fields.parent : null,
    created: req("created"),
  }
}

// ---------------------------------------------------------------------------
// Lifecycle operations over a repo root's work/ tree.
// ---------------------------------------------------------------------------

export const ACTIVE_DIR = "work/items/active"
export const ARCHIVE_DIR = "work/items/.archive"

const folderName = (meta: Pick<WorkItemMeta, "id" | "slug">) => `${meta.id}-${meta.slug}`

export interface OpenInput {
  title: string
  origin: Origin
  parent?: string | null
  now?: number
}

export interface OpenResult {
  meta: WorkItemMeta
  dir: string
}

/** Graduate a work-item: mint id, create the folder, write work.md. */
export async function openWorkItem(root: string, input: OpenInput): Promise<OpenResult> {
  const id = mintId(input.now ?? Date.now())
  const slug = slugify(input.title)
  const meta: WorkItemMeta = {
    id,
    slug,
    title: input.title,
    origin: input.origin,
    status: "active",
    reason: null,
    parent: input.parent ?? null,
    created: idTimestamp(id).toISOString(),
  }
  const dir = join(root, ACTIVE_DIR, folderName(meta))
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, "work.md"), serializeWorkMd(meta))
  return { meta, dir }
}

function isMissingPath(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

async function isDir(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory()
  } catch (error) {
    if (isMissingPath(error)) return false
    throw error
  }
}

interface ActiveWorkMd {
  dir: string
  text: string
}

async function readActiveWorkMd(root: string): Promise<ActiveWorkMd[]> {
  const base = join(root, ACTIVE_DIR)
  let entries: string[]
  try {
    entries = await readdir(base)
  } catch (error) {
    if (isMissingPath(error)) return []
    throw error
  }

  const records: ActiveWorkMd[] = []
  for (const entry of entries) {
    const dir = join(base, entry)
    if (!(await isDir(dir))) continue
    try {
      records.push({ dir, text: await readFile(join(dir, "work.md"), "utf8") })
    } catch (error) {
      if (isMissingPath(error)) continue // folders without work.md are not work-items
      throw error
    }
  }
  return records
}

function withWorkMdPath<T>(record: ActiveWorkMd, parse: () => T): T {
  try {
    return parse()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${join(record.dir, "work.md")}: ${message}`, { cause: error })
  }
}

/** Strict lifecycle view used by open/close operations and canonical metadata tests. */
export async function listActive(root: string): Promise<WorkItemMeta[]> {
  const items = (await readActiveWorkMd(root)).map((record) =>
    withWorkMdPath(record, () => parseWorkMd(record.text)),
  )
  return items.sort((a, b) => a.id.localeCompare(b.id)) // chronological via ULID
}

export interface WorkItemIndexEntry {
  id: string
  title: string
  status: string
  parent: string | null
}

function parseLegacyWorkItemIndexEntry(text: string, fallbackId: string): WorkItemIndexEntry {
  const field = (name: string): string | null => {
    const match = text.match(new RegExp(`^-\\s+\\*\\*${name}:\\*\\*\\s*(.+)$`, "im"))
    return match?.[1]?.trim() || null
  }
  const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim()
  const id = field("Id") || fallbackId
  if (!title) throw new Error("work.md: missing required field 'title'")
  return {
    id,
    title,
    status: field("Status") || "unknown",
    parent: field("Parent") || field("Parent-id"),
  }
}

function decodeIndexScalar(value: string | undefined): string | null {
  if (!value) return null
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const decoded = JSON.parse(value)
      return typeof decoded === "string" ? decoded : value
    } catch {
      return value
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

function parseWorkItemIndexEntry(text: string, fallbackId: string): WorkItemIndexEntry {
  if (!text.startsWith("---\n")) return parseLegacyWorkItemIndexEntry(text, fallbackId)
  const fields = parseFrontmatterFields(text)
  const title = decodeIndexScalar(fields.title) || text.match(/^#\s+(.+)$/m)?.[1]?.trim()
  if (!title) throw new Error("work.md: missing required field 'title'")
  return {
    id: decodeIndexScalar(fields.id) || fallbackId,
    title,
    status: decodeIndexScalar(fields.status) || "unknown",
    parent: decodeIndexScalar(fields.parent || fields["parent-id"]),
  }
}

/**
 * Read the stable query projection shared by canonical and historical work.md
 * files. Listing needs identity, title, status, and parent only; lifecycle-only
 * fields remain strict in parseWorkMd rather than blocking read-only discovery.
 */
export async function listWorkItemIndex(root: string): Promise<WorkItemIndexEntry[]> {
  const items = (await readActiveWorkMd(root)).map((record) => {
    const fallbackId = basename(record.dir).split("-", 1)[0]
    return withWorkMdPath(record, () => parseWorkItemIndexEntry(record.text, fallbackId))
  })
  return items.sort((a, b) => a.id.localeCompare(b.id))
}

export async function listChildren(root: string, parentId: string): Promise<WorkItemIndexEntry[]> {
  return (await listWorkItemIndex(root)).filter((item) => item.parent === parentId)
}

export interface EpicGroup {
  /** The id referenced by each child, even when the epic record is missing. */
  parentId: string
  /** The epic index entry, or null when the parent is absent from active work. */
  epic: WorkItemIndexEntry | null
  /** Direct child work-items ordered chronologically. */
  children: WorkItemIndexEntry[]
}

/**
 * List active epic groups.
 *
 * Epic is a relationship, not a second storage type: a work-item becomes an
 * epic when another active work-item references its id as `parent`. Dangling
 * groups remain visible so an agent can repair broken parent references rather
 * than silently hiding their children.
 */
export async function listEpics(root: string): Promise<EpicGroup[]> {
  const active = await listWorkItemIndex(root)
  const byId = new Map(active.map((item) => [item.id, item]))
  const childrenByParent = new Map<string, WorkItemMeta[]>()

  for (const item of active) {
    if (!item.parent) continue
    const children = childrenByParent.get(item.parent) ?? []
    children.push(item)
    childrenByParent.set(item.parent, children)
  }

  return [...childrenByParent.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([parentId, children]) => ({
      parentId,
      epic: byId.get(parentId) ?? null,
      children,
    }))
}

export interface CloseInput {
  status: Exclude<Status, "active">
  reason: string
}

/** Move helper: prefer `git mv` to preserve history, fall back to fs rename. */
async function moveFolder(root: string, from: string, to: string): Promise<void> {
  const res = spawnSync("git", ["mv", from, to], { cwd: root, stdio: "ignore" })
  if (res.status === 0) return
  await rename(from, to)
}

/** Archive a work-item: flip status+reason in work.md, then move to .archive. */
export async function closeWorkItem(root: string, id: string, input: CloseInput): Promise<string> {
  if (!input.reason?.trim()) throw new Error("closeWorkItem: a terminal reason is mandatory")
  const base = join(root, ACTIVE_DIR)
  const match = (await readdir(base)).find((e) => e.startsWith(`${id}-`))
  if (!match) throw new Error(`closeWorkItem: no active work-item with id ${id}`)
  const from = join(base, match)
  const meta = parseWorkMd(await readFile(join(from, "work.md"), "utf8"))
  meta.status = input.status
  meta.reason = input.reason.trim()
  await writeFile(join(from, "work.md"), serializeWorkMd(meta))
  await mkdir(join(root, ARCHIVE_DIR), { recursive: true })
  const to = join(root, ARCHIVE_DIR, match)
  await moveFolder(root, from, to)
  return to
}
