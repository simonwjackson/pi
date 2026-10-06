/**
 * apply-local-patches
 *
 * Keeps the local package patches under ~/.pi/patches/ applied across pi
 * updates. Every `pi install` / package update reinstalls npm packages like
 * pi-multi-pass and pi-subagents from scratch, silently reverting any local
 * source patches we depend on.
 *
 * On session_start this runs each ~/.pi/patches/<name>/apply.mjs in apply mode.
 * The apply scripts are idempotent: when a patch is already present they print
 * `[already-applied]` and change nothing. The only time real work happens is
 * the first session after an update clobbered a patch.
 *
 * Important limitation: pi has usually already loaded the (now-unpatched)
 * extension by the time this runs, so a freshly re-applied patch only takes
 * effect on the NEXT launch. When that happens we surface a notice telling the
 * user to restart. Steady-state (patches already applied) is silent.
 *
 * To skip a run: set PI_SKIP_LOCAL_PATCHES=1.
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

const PATCHES_DIR = path.join(os.homedir(), ".pi", "patches");

interface PatchResult {
	name: string;
	freshlyApplied: boolean;
	errored: boolean;
	output: string;
}

function runApplyScript(name: string, scriptPath: string): Promise<PatchResult> {
	return new Promise((resolve) => {
		// Use the same node that's running pi so we don't depend on PATH.
		const child = spawn(process.execPath, [scriptPath], {
			cwd: path.dirname(scriptPath),
			stdio: ["ignore", "pipe", "pipe"],
		});
		let out = "";
		child.stdout.on("data", (chunk) => {
			out += String(chunk);
		});
		child.stderr.on("data", (chunk) => {
			out += String(chunk);
		});
		child.on("error", (err) => {
			resolve({ name, freshlyApplied: false, errored: true, output: String(err?.message ?? err) });
		});
		child.on("close", (code) => {
			// apply.mjs prints a per-target tag line. A freshly applied patch is
			// tagged `[applied]`; an idempotent no-op is `[already-applied]`.
			const freshlyApplied = out.split("\n").some((line) => line.trimStart().startsWith("[applied]"));
			resolve({ name, freshlyApplied, errored: code !== 0, output: out });
		});
		if (typeof child.unref === "function") child.unref();
	});
}

async function applyAllPatches(ctx: ExtensionContext): Promise<void> {
	if (process.env.PI_SKIP_LOCAL_PATCHES === "1") return;

	let entries: string[];
	try {
		const dirents = await readdir(PATCHES_DIR, { withFileTypes: true });
		entries = dirents.filter((d) => d.isDirectory()).map((d) => d.name);
	} catch {
		// No patches dir — nothing to do.
		return;
	}

	const scripts = entries
		.map((name) => ({ name, scriptPath: path.join(PATCHES_DIR, name, "apply.mjs") }))
		.filter(({ scriptPath }) => existsSync(scriptPath));

	if (scripts.length === 0) return;

	const results = await Promise.all(scripts.map(({ name, scriptPath }) => runApplyScript(name, scriptPath)));

	const reapplied = results.filter((r) => r.freshlyApplied).map((r) => r.name);
	const errored = results.filter((r) => r.errored && !r.freshlyApplied);

	if (reapplied.length > 0) {
		ctx.ui.notify(
			`Re-applied local patch(es) after an update: ${reapplied.join(", ")}.\n` +
				"Restart pi so the patched extension(s) take effect.",
			"warning",
		);
	}

	for (const r of errored) {
		ctx.ui.notify(`Local patch '${r.name}' failed to apply:\n${r.output.trim()}`, "error");
	}
}

export default function applyLocalPatchesExtension(pi: ExtensionAPI): void {
	pi.on("session_start", async (_event, ctx) => {
		// Fire and forget — never block startup on patch maintenance.
		void applyAllPatches(ctx).catch(() => {
			/* best-effort */
		});
	});

	pi.registerCommand("patches-apply", {
		description: "Re-apply all local package patches under ~/.pi/patches/ (idempotent).",
		handler: async (_args, ctx) => {
			await applyAllPatches(ctx);
			ctx.ui.notify("Local patches checked.", "info");
		},
	});
}
