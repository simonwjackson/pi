/**
 * minimal-footer
 *
 * Replaces pi-coding-agent's built-in stats footer line with a stripped-down
 * version that only shows:
 *   - context usage  (`46.9%/286k`)
 *   - model id       (`claude-opus-4-7`)
 *   - thinking level (`• high`)
 *
 * Drops everything else from that line: token counts (↑/↓), cache R/W,
 * cumulative cost, `(sub)`, `(auto)`, `(provider)` prefix.
 *
 * The pwd/branch/session line above is unchanged. Extension status chunks
 * are inlined immediately after the context percentage on the stats line
 * instead of getting their own line below.
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import type { ReadonlyFooterDataProvider } from "@mariozechner/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@mariozechner/pi-tui";
import type { Theme } from "@mariozechner/pi-coding-agent";

// Structural Component shape. We avoid importing Component/TUI from pi-tui
// directly because the extension's pi-tui copy is a different version from
// the one bundled inside pi-coding-agent, and TS treats their private fields
// as incompatible nominal types.
interface ComponentLike {
	render(width: number): string[];
	invalidate(): void;
}

// ---------------------------------------------------------------------------
// Helpers (mirrored from pi-coding-agent's built-in footer so behavior matches).
// ---------------------------------------------------------------------------

function formatTokens(count: number): string {
	if (count < 1000) return String(count);
	if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`;
	if (count < 1_000_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
	return `${(count / 1_000_000_000).toFixed(1)}B`;
}

/**
 * Sanitize text for display in a single-line status.
 * Matches pi-coding-agent's built-in footer: collapse whitespace, leave
 * ANSI escape sequences (ESC = \x1b) intact so theme colors render.
 */
function sanitizeStatusText(text: string): string {
	return text
		.replace(/[\r\n\t]/g, " ")
		.replace(/ +/g, " ")
		.trim();
}

function replaceHome(p: string): string {
	const home = process.env.HOME || process.env.USERPROFILE;
	if (home && p.startsWith(home)) return `~${p.slice(home.length)}`;
	return p;
}

// ---------------------------------------------------------------------------
// Minimal footer component.
// ---------------------------------------------------------------------------

interface FooterDeps {
	ctx: ExtensionContext;
	pi: ExtensionAPI;
	theme: Theme;
	footerData: ReadonlyFooterDataProvider;
}

class MinimalFooter implements ComponentLike {
	private readonly deps: FooterDeps;

	constructor(deps: FooterDeps) {
		this.deps = deps;
	}

	invalidate(): void {
		// No cached state.
	}

	render(width: number): string[] {
		const { ctx, pi, theme, footerData } = this.deps;

		// --- Line 1: pwd (with git branch + session name), dim. ---
		let pwd = replaceHome(process.cwd());
		const branch = footerData.getGitBranch();
		if (branch) pwd = `${pwd} (${branch})`;
		const sessionName = ctx.sessionManager.getSessionName?.();
		if (sessionName) pwd = `${pwd} • ${sessionName}`;
		const pwdLine = truncateToWidth(theme.fg("dim", pwd), width, theme.fg("dim", "..."));

		// --- Line 2: minimal stats. ---
		const model = ctx.model;
		const usage = ctx.getContextUsage();
		const contextWindow = usage?.contextWindow ?? model?.contextWindow ?? 0;
		const ctxPercent = usage?.percent;
		const percentText = ctxPercent === null || ctxPercent === undefined
			? "?"
			: ctxPercent.toFixed(1);
		const ctxDisplay = percentText === "?"
			? `?/${formatTokens(contextWindow)}`
			: `${percentText}%/${formatTokens(contextWindow)}`;

		// Color thresholds match the built-in footer.
		let ctxColored: string;
		if (typeof ctxPercent === "number" && ctxPercent > 90) {
			ctxColored = theme.fg("error", ctxDisplay);
		} else if (typeof ctxPercent === "number" && ctxPercent > 70) {
			ctxColored = theme.fg("warning", ctxDisplay);
		} else {
			ctxColored = ctxDisplay;
		}

		// Inline extension statuses right after the context %, sorted by status
		// key for stable ordering. We keep the
		// chip chunk separate from `ctxColored` so we can skip the outer dim
		// wrapper on it — the chips carry their own 24-bit colors and dim() on
		// top would wash them out.
		const exts = footerData.getExtensionStatuses();
		let chipText = "";
		if (exts.size > 0) {
			chipText = Array.from(exts.entries())
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([, text]) => sanitizeStatusText(text))
				.join(" ");
		}
		const leftSide = chipText.length > 0 ? `${ctxColored}  ${chipText}` : ctxColored;

		// Right side: model + thinking. No provider prefix.
		const modelName = model?.id ?? "no-model";
		let right = modelName;
		if (model?.reasoning) {
			const level = pi.getThinkingLevel?.() ?? "off";
			right = level === "off" ? `${modelName} • thinking off` : `${modelName} • ${level}`;
		}

		const leftWidth = visibleWidth(leftSide);
		const rightWidth = visibleWidth(right);
		const minPadding = 2;

		let statsLine: string;
		if (leftWidth + minPadding + rightWidth <= width) {
			const padding = " ".repeat(width - leftWidth - rightWidth);
			statsLine = leftSide + padding + right;
		} else if (leftWidth + minPadding < width) {
			const avail = width - leftWidth - minPadding;
			const truncated = truncateToWidth(right, Math.max(0, avail), "");
			const padding = " ".repeat(Math.max(0, width - leftWidth - visibleWidth(truncated)));
			statsLine = leftSide + padding + truncated;
		} else {
			statsLine = truncateToWidth(leftSide, width, "...");
		}

		// Dim ctx% and the right-side (padding + model + thinking) independently.
		// Leave the chip chunk raw so its own colors render at full saturation.
		// truncateToWidth above may have eaten some of `leftSide`; rebuild from
		// pieces so we know exactly where the chip chunk starts and ends.
		const trailing = statsLine.slice(leftSide.length);
		let renderedLeft: string;
		if (chipText.length === 0) {
			renderedLeft = theme.fg("dim", statsLine.slice(0, statsLine.length - trailing.length));
		} else {
			const chipStart = ctxColored.length + 2; // two-space separator
			const beforeChips = statsLine.slice(0, chipStart);
			const chipRaw = statsLine.slice(chipStart, leftSide.length);
			renderedLeft = theme.fg("dim", beforeChips) + chipRaw;
		}
		const dimmedStatsLine = renderedLeft + theme.fg("dim", trailing);

		return [pwdLine, dimmedStatsLine];
	}
}

// ---------------------------------------------------------------------------
// Extension wiring.
// ---------------------------------------------------------------------------

export default function minimalFooterExtension(pi: ExtensionAPI): void {
	const install = (ctx: ExtensionContext): void => {
		try {
			// Cast the factory: pi-coding-agent's setFooter wants a Component from
			// the pi-tui version it imports internally. Our structural type matches
			// shape but not nominal identity, so we cast at the boundary.
			const factory = (_tui: unknown, theme: Theme, footerData: ReadonlyFooterDataProvider) =>
				new MinimalFooter({ ctx, pi, theme, footerData });
			(ctx.ui.setFooter as unknown as (f: typeof factory) => void)(factory);
		} catch {
			// setFooter is interactive-mode only; ignore in RPC/print modes.
		}
	};

	pi.on("session_start", async (_event, ctx) => {
		install(ctx);
	});

	pi.on("session_shutdown", async (_event, ctx) => {
		try {
			ctx.ui.setFooter(undefined);
		} catch {
			// ignore
		}
	});
}
