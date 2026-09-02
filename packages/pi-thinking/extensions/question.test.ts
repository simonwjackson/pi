import { describe, expect, test } from "bun:test";
import question from "./question";

/**
 * Real UI context with configurable answers, standing in for a host's dialogs.
 *
 * `custom` throws on purpose: a host without a terminal must never reach it, and
 * a test that silently tolerated it would reproduce the defect it guards.
 */
function recordingUi(answers: { select?: string | undefined; input?: string | undefined } = {}) {
	const calls: { select: { title: string; options: string[] }[]; input: { title: string }[] } = { select: [], input: [] };
	return {
		calls,
		ui: {
			select: async (title: string, options: string[]) => {
				calls.select.push({ title, options });
				return answers.select;
			},
			input: async (title: string) => {
				calls.input.push({ title });
				return answers.input;
			},
			custom: async () => {
				throw new Error("ui.custom must not run without a terminal");
			},
		},
	};
}

/** Minimal real ExtensionAPI that keeps the tool the extension registers. */
function registerQuestionTool() {
	let registered: any;
	question({ registerTool: (tool: unknown) => { registered = tool; } } as never);
	if (!registered) throw new Error("the extension registered no tool");
	return registered;
}

const OPTIONS = [{ label: "Rebase" }, { label: "Merge", description: "keeps the merge commit" }];

async function ask(ctx: Record<string, unknown>, params: Record<string, unknown> = { question: "How should I land it?", options: OPTIONS }) {
	return await registerQuestionTool().execute("call-1", params, undefined, undefined, ctx);
}

describe("question tool outside a terminal", () => {
	test("asks through dialogs and reports the chosen option", async () => {
		const { ui, calls } = recordingUi({ select: "Merge" });

		const result = await ask({ mode: "rpc", hasUI: true, ui });

		expect(result.content[0].text).toBe("User selected: 2. Merge");
		expect(result.details.answer).toBe("Merge");
		expect(result.details.wasCustom).toBe(false);
		// The freeform choice is offered as a dialog option, as it is in the TUI.
		expect(calls.select[0].options).toEqual(["Rebase", "Merge", "Type something."]);
	});

	test("collects free text when the user picks the freeform option", async () => {
		const { ui, calls } = recordingUi({ select: "Type something.", input: "  squash it  " });

		const result = await ask({ mode: "rpc", hasUI: true, ui });

		expect(result.content[0].text).toBe("User wrote: squash it");
		expect(result.details.wasCustom).toBe(true);
		expect(calls.input).toHaveLength(1);
	});

	test("reports a cancel only when the user really dismissed the dialog", async () => {
		const { ui } = recordingUi({ select: undefined });

		const result = await ask({ mode: "rpc", hasUI: true, ui });

		expect(result.content[0].text).toBe("User cancelled the selection");
		expect(result.details.answer).toBeNull();
	});

	test("says the UI is unavailable rather than inventing a cancel when there is no UI", async () => {
		const { ui } = recordingUi();

		const result = await ask({ mode: "print", hasUI: false, ui });

		expect(result.content[0].text).toContain("UI not available");
	});

	// Hosts on the older SDK have no `mode`, and there `hasUI` is false outside
	// the TUI. `hasUI: true` on such a host therefore means a real terminal.
	test("keeps using the terminal component on a host that reports no mode", async () => {
		const { ui } = recordingUi({ select: "Merge" });

		await expect(ask({ hasUI: true, ui })).rejects.toThrow("ui.custom must not run without a terminal");
	});
});
