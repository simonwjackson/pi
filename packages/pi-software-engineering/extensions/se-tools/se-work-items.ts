import type { ExtensionAPI } from "@mariozechner/pi-coding-agent"
import { Type } from "@sinclair/typebox"

import {
  listChildren,
  listEpics,
  listWorkItemIndex,
  type WorkItemIndexEntry,
} from "../work-items.ts"

const WorkItemIdSchema = Type.String({
  description: "Work-item id referenced by work.md.",
  minLength: 1,
  pattern: "^[^\\r\\n]+$",
})

const WorkItemListSchema = Type.Union([
  Type.Object({
    view: Type.Optional(Type.Literal("active")),
  }, { additionalProperties: false }),
  Type.Object({
    view: Type.Literal("epics"),
  }, { additionalProperties: false }),
  Type.Object({
    view: Type.Literal("children"),
    parent: WorkItemIdSchema,
  }, { additionalProperties: false }),
])

type WorkItemListParams = typeof WorkItemListSchema.static

function errorResult(text: string) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text }],
  }
}

function renderItem(item: WorkItemIndexEntry): string {
  return `- ${item.id} (${item.status}): ${item.title}${item.parent ? ` (parent: ${item.parent})` : ""}`
}

export function registerWorkItemTools(pi: ExtensionAPI, _packageRoot: string): void {
  pi.registerTool({
    name: "work_item_list",
    label: "Work item: List",
    description:
      "List work-items stored under work/items/active, epic groups, or the direct children of one epic. Epic groups are derived from work.md parent references; a parent absent from active work may be missing or archived.",
    promptSnippet: "List active work-items or epics",
    promptGuidelines: [
      "Use view='epics' when the user asks for epics, grouped stories, initiatives with children, or the work hierarchy.",
      "Use view='children' with parent when the user asks what belongs to one epic.",
      "Use view='active' or omit view for a flat chronological list of work-item folders under work/items/active, including legacy status values.",
      "When an epic parent is unavailable from active work, check work/items/.archive/ before treating the parent reference as broken.",
      "Implementation tasks are sections of a child work-item's plan.md, not separate work-items.",
    ],
    parameters: WorkItemListSchema,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const p = params as WorkItemListParams
      const root = ctx?.cwd ?? process.cwd()

      try {
        if (p.view === "epics") {
          const groups = await listEpics(root)
          const text = groups.length
            ? groups
                .map((group) => {
                  const heading = group.epic
                    ? `${group.parentId}: ${group.epic.title}`
                    : `${group.parentId}: [parent unavailable from active work]`
                  return [heading, ...group.children.map((child) => `  ${renderItem(child)}`)].join("\n")
                })
                .join("\n")
            : "(no active epic groups)"
          return {
            content: [{ type: "text" as const, text }],
            details: { view: "epics", groups, count: groups.length },
          }
        }

        if (p.view === "children") {
          const items = await listChildren(root, p.parent)
          return {
            content: [
              {
                type: "text" as const,
                text: items.length
                  ? items.map(renderItem).join("\n")
                  : `(no active child work-items for ${p.parent})`,
              },
            ],
            details: { view: "children", parent: p.parent, items, count: items.length },
          }
        }

        const items = await listWorkItemIndex(root)
        return {
          content: [
            {
              type: "text" as const,
              text: items.length ? items.map(renderItem).join("\n") : "(no active work-items)",
            },
          ],
          details: { view: "active", items, count: items.length },
        }
      } catch (error) {
        return errorResult(`work_item_list: ${error instanceof Error ? error.message : String(error)}`)
      }
    },
  })
}
