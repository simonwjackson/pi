import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { Type, type Static } from "@sinclair/typebox";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Text } from "@mariozechner/pi-tui";

const GithubActionsRunListParams = Type.Object({
	workflow: Type.Optional(Type.String({ description: "Single workflow file/name/id to list, e.g. build-sm8550.yml." })),
	workflows: Type.Optional(
		Type.Array(Type.String(), {
			description: "Workflow file/name/id values to list in one call, e.g. build-image-only.yml and build-sm8550.yml.",
		}),
	),
	branch: Type.Optional(Type.String({ description: "Branch to filter on, e.g. main. Defaults to current git branch, then main." })),
	limit: Type.Optional(Type.Number({ description: "Runs to list per workflow. Default: 5." })),
	owner: Type.Optional(Type.String({ description: "GitHub owner. Defaults to gh repo view for cwd." })),
	repo: Type.Optional(Type.String({ description: "GitHub repository name. Defaults to gh repo view for cwd." })),
});

const GithubActionsSupervisorParams = Type.Object({
	runId: Type.Optional(
		Type.Union([Type.String(), Type.Number()], {
			description: "Existing GitHub Actions run ID to supervise.",
		}),
	),
	workflow: Type.Optional(
		Type.String({
			description:
				"Workflow file/name/id to dispatch or locate, e.g. build-sm8550.yml. If runId is omitted, workflow is dispatched by default.",
		}),
	),
	ref: Type.Optional(Type.String({ description: "Git ref to dispatch/list on. Defaults to current git branch, then 'main'." })),
	inputs: Type.Optional(
		Type.Record(Type.String(), Type.String(), {
			description: "Workflow dispatch inputs, passed as repeated gh workflow run -f key=value.",
		}),
	),
	dispatch: Type.Optional(
		Type.Boolean({
			description:
				"Whether to dispatch workflow before supervising. Defaults to true when workflow is set and runId is omitted; false otherwise.",
		}),
	),
	pollIntervalSeconds: Type.Optional(Type.Number({ description: "Polling interval. Default: 30 seconds." })),
	timeoutSeconds: Type.Optional(Type.Number({ description: "Overall timeout. Default: 4 hours." })),
	staleAfterSeconds: Type.Optional(
		Type.Number({ description: "Report a stale warning when run.updatedAt has not changed for this long. Default: 20 minutes." }),
	),
	failOnStale: Type.Optional(Type.Boolean({ description: "Fail instead of warning when staleAfterSeconds is exceeded." })),
	downloadArtifacts: Type.Optional(Type.Boolean({ description: "Download artifacts on successful completion. Default: false." })),
	artifactNames: Type.Optional(
		Type.Array(Type.String(), {
			description: "Specific artifact names to download. Empty/omitted downloads all non-dockerbuild artifacts.",
		}),
	),
	artifactDir: Type.Optional(Type.String({ description: "Directory for artifact downloads. Default: ./github-artifacts/<runId>." })),
	includeFailedLogs: Type.Optional(Type.Boolean({ description: "Include gh run view --log-failed output on failure. Default: true." })),
	owner: Type.Optional(Type.String({ description: "GitHub owner. Defaults to gh repo view for cwd." })),
	repo: Type.Optional(Type.String({ description: "GitHub repository name. Defaults to gh repo view for cwd." })),
});

const GithubPullRequestSupervisorParams = Type.Object({
	pr: Type.Optional(
		Type.Union([Type.String(), Type.Number()], {
			description: "PR number, URL, or branch to supervise. Defaults to the PR for the current branch.",
		}),
	),
	pollIntervalSeconds: Type.Optional(Type.Number({ description: "Polling interval. Default: 30 seconds." })),
	timeoutSeconds: Type.Optional(Type.Number({ description: "Overall timeout. Default: 2 hours." })),
	requireApproval: Type.Optional(Type.Boolean({ description: "Require reviewDecision=APPROVED before success. Default: true." })),
	mergeWhenReady: Type.Optional(
		Type.Boolean({ description: "Merge the PR after approval and successful checks. Uses rebase only. Default: false." }),
	),
	enableAutoMerge: Type.Optional(
		Type.Boolean({ description: "Enable GitHub auto-merge with --rebase when waiting on checks/reviews. Default: false." }),
	),
	deleteRemoteBranch: Type.Optional(Type.Boolean({ description: "Pass --delete-branch when merging. Default: true." })),
	cleanupWorktree: Type.Optional(
		Type.Boolean({ description: "After merge/close, remove the current git worktree and local branch if safe. Default: false." }),
	),
	worktreePath: Type.Optional(Type.String({ description: "Worktree path to remove. Defaults to the current git top-level." })),
	deleteLocalBranch: Type.Optional(Type.Boolean({ description: "Delete the local feature branch during worktree cleanup. Default: true." })),
	includeChecks: Type.Optional(Type.Boolean({ description: "Include status check rollup details in the final result. Default: true." })),
});

type GithubActionsRunListParamsType = Static<typeof GithubActionsRunListParams>;
type GithubActionsSupervisorParamsType = Static<typeof GithubActionsSupervisorParams>;
type GithubPullRequestSupervisorParamsType = Static<typeof GithubPullRequestSupervisorParams>;

type CommandResult = {
	stdout: string;
	stderr: string;
	exitCode: number | null;
};

type StepInfo = {
	name?: string;
	status?: string;
	conclusion?: string;
	startedAt?: string;
	completedAt?: string;
};

type JobInfo = {
	name: string;
	status: string;
	conclusion?: string;
	startedAt?: string;
	completedAt?: string;
	url?: string;
	steps?: StepInfo[];
};

type RunView = {
	status: string;
	conclusion?: string;
	url?: string;
	updatedAt?: string;
	createdAt?: string;
	headSha?: string;
	jobs?: JobInfo[];
};

type ArtifactInfo = {
	name: string;
	size_in_bytes?: number;
	expired?: boolean;
	archive_download_url?: string;
};

type RunListInfo = {
	databaseId: number;
	status: string;
	conclusion?: string;
	headSha?: string;
	createdAt?: string;
	updatedAt?: string;
	url?: string;
	event?: string;
};

type WorkflowRunList = {
	workflow: string;
	runs: RunListInfo[];
};

type PullRequestCheck = {
	__typename?: string;
	name?: string;
	context?: string;
	workflowName?: string;
	status?: string;
	state?: string;
	conclusion?: string;
	detailsUrl?: string;
	targetUrl?: string;
	startedAt?: string;
	completedAt?: string;
};

type PullRequestView = {
	url: string;
	number: number;
	state: string;
	isDraft?: boolean;
	reviewDecision?: string;
	mergeStateStatus?: string;
	headRefName?: string;
	baseRefName?: string;
	statusCheckRollup?: PullRequestCheck[];
};

type PullRequestGate = {
	ready: boolean;
	blocked: boolean;
	waiting: boolean;
	reasons: string[];
	checkSummary: string[];
};

function resultText(text: string, details?: unknown, isError = false) {
	return {
		content: [{ type: "text" as const, text }],
		details,
		isError,
	};
}

function sleep(ms: number, signal?: AbortSignal) {
	return new Promise<void>((resolveSleep, reject) => {
		if (signal?.aborted) return reject(new Error("aborted"));
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolveSleep();
		}, ms);
		function onAbort() {
			clearTimeout(timer);
			reject(new Error("aborted"));
		}
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}

function commandExists(command: string) {
	return spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0;
}

function ghInvocation(args: string[]) {
	if (process.env.GH_BIN) return { command: process.env.GH_BIN, args };
	// Pi/coding-agent shells may have different PATHs from the user's login
	// shell. Always source GitHub CLI from nixpkgs when Nix is available so the
	// extension behaves deterministically regardless of whether `gh` happens to
	// be installed on the host PATH.
	if (commandExists("nix")) return { command: "nix", args: ["run", "nixpkgs#gh", "--", ...args] };
	return { command: "gh", args };
}

function runGh(args: string[], cwd: string, signal?: AbortSignal): Promise<CommandResult> {
	return new Promise((resolveCommand, reject) => {
		const invocation = ghInvocation(args);
		const child = spawn(invocation.command, invocation.args, { cwd, signal });
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
		child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
		child.on("error", (err) => reject(err));
		child.on("close", (exitCode) => resolveCommand({ stdout, stderr, exitCode }));
	});
}

function runGit(args: string[], cwd: string): Promise<CommandResult> {
	return new Promise((resolveCommand) => {
		const child = spawn("git", args, { cwd });
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
		child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
		child.on("error", (err) => resolveCommand({ stdout, stderr: String(err), exitCode: 127 }));
		child.on("close", (exitCode) => resolveCommand({ stdout, stderr, exitCode }));
	});
}

async function ghJson<T>(args: string[], cwd: string, signal?: AbortSignal): Promise<T> {
	const res = await runGh(args, cwd, signal);
	if (res.exitCode !== 0) {
		throw new Error(`gh ${args.join(" ")} failed (${res.exitCode})\n${res.stderr || res.stdout}`);
	}
	try {
		return JSON.parse(res.stdout) as T;
	} catch (error) {
		throw new Error(`gh ${args.join(" ")} returned non-JSON: ${String(error)}\n${res.stdout.slice(0, 2000)}`);
	}
}

async function defaultRef(cwd: string): Promise<string> {
	const branch = await runGit(["branch", "--show-current"], cwd);
	const text = branch.stdout.trim();
	return text || "main";
}

async function resolveRepo(cwd: string, owner?: string, repo?: string, signal?: AbortSignal) {
	if (owner && repo) return { owner, repo };
	const data = await ghJson<{ owner: { login: string }; name: string }>(
		["repo", "view", "--json", "owner,name"],
		cwd,
		signal,
	);
	return { owner: owner ?? data.owner.login, repo: repo ?? data.name };
}

function summarizeJobs(jobs: JobInfo[] = []) {
	return jobs.map((job) => {
		const conclusion = job.conclusion ? ` ${job.conclusion}` : "";
		return `${job.name}: ${job.status}${conclusion}`;
	});
}

function summarizeFailedJobs(jobs: JobInfo[] = []) {
	const failed = jobs.filter((job) => job.conclusion && job.conclusion !== "success" && job.conclusion !== "skipped");
	return failed.map((job) => {
		const failedSteps = (job.steps ?? [])
			.filter((step) => step.conclusion && step.conclusion !== "success" && step.conclusion !== "skipped")
			.map((step) => `${step.name ?? "step"}: ${step.conclusion}`);
		return `${job.name}: ${job.conclusion}${failedSteps.length ? `\n  ${failedSteps.join("\n  ")}` : ""}`;
	});
}

async function dispatchWorkflow(params: GithubActionsSupervisorParamsType, cwd: string, ref: string, signal?: AbortSignal) {
	if (!params.workflow) throw new Error("workflow is required when dispatch=true");
	const startedAt = new Date(Date.now() - 5000).toISOString();
	const args = ["workflow", "run", params.workflow, "--ref", ref];
	for (const [key, value] of Object.entries(params.inputs ?? {})) {
		args.push("-f", `${key}=${value}`);
	}
	const res = await runGh(args, cwd, signal);
	if (res.exitCode !== 0) {
		throw new Error(`gh ${args.join(" ")} failed (${res.exitCode})\n${res.stderr || res.stdout}`);
	}
	// GitHub may take a few seconds to surface the queued run.
	for (let attempt = 0; attempt < 30; attempt++) {
		await sleep(3000, signal);
		const runs = await ghJson<
			Array<{ databaseId: number; createdAt: string; status: string; conclusion?: string; headBranch?: string; url?: string }>
		>(
			[
				"run",
				"list",
				"--workflow",
				params.workflow,
				"--limit",
				"20",
				"--json",
				"databaseId,createdAt,status,conclusion,headBranch,url",
			],
			cwd,
			signal,
		);
		const matching = runs.find((run) => new Date(run.createdAt).getTime() >= new Date(startedAt).getTime());
		if (matching) return String(matching.databaseId);
	}
	throw new Error(`Dispatched ${params.workflow}, but could not discover the new run id within 90s.`);
}

async function listArtifacts(owner: string, repo: string, runId: string, cwd: string, signal?: AbortSignal) {
	const data = await ghJson<{ artifacts: ArtifactInfo[] }>(
		["api", `repos/${owner}/${repo}/actions/runs/${runId}/artifacts`],
		cwd,
		signal,
	);
	return data.artifacts ?? [];
}

async function downloadArtifacts(
	runId: string,
	artifactNames: string[] | undefined,
	artifactDir: string,
	cwd: string,
	signal?: AbortSignal,
) {
	mkdirSync(artifactDir, { recursive: true });
	const downloaded: string[] = [];
	if (artifactNames && artifactNames.length > 0) {
		for (const name of artifactNames) {
			const res = await runGh(["run", "download", runId, "-n", name, "-D", artifactDir], cwd, signal);
			if (res.exitCode !== 0) throw new Error(`artifact download failed for ${name}\n${res.stderr || res.stdout}`);
			downloaded.push(name);
		}
		return downloaded;
	}
	const res = await runGh(["run", "download", runId, "-D", artifactDir], cwd, signal);
	if (res.exitCode !== 0) throw new Error(`artifact download failed\n${res.stderr || res.stdout}`);
	downloaded.push("*");
	return downloaded;
}

async function failedLogs(runId: string, cwd: string, signal?: AbortSignal) {
	const res = await runGh(["run", "view", runId, "--log-failed"], cwd, signal);
	const text = (res.stdout || res.stderr).trim();
	return text.slice(-40_000);
}

function shortSha(sha?: string) {
	return sha ? sha.slice(0, 7) : "";
}

async function executeRunList(params: GithubActionsRunListParamsType, ctx: { cwd: string }, signal?: AbortSignal) {
	const cwd = ctx.cwd;
	const branch = params.branch ?? (await defaultRef(cwd));
	const limit = String(Math.max(1, Math.floor(params.limit ?? 5)));
	const repo = await resolveRepo(cwd, params.owner, params.repo, signal);
	const workflows = params.workflows?.length ? params.workflows : params.workflow ? [params.workflow] : [];
	if (workflows.length === 0) throw new Error("workflow or workflows is required.");

	const lists: WorkflowRunList[] = [];
	for (const workflow of workflows) {
		const runs = await ghJson<RunListInfo[]>(
			[
				"run",
				"list",
				"--repo",
				`${repo.owner}/${repo.repo}`,
				"--workflow",
				workflow,
				"--branch",
				branch,
				"--limit",
				limit,
				"--json",
				"databaseId,status,conclusion,headSha,createdAt,updatedAt,url,event",
			],
			cwd,
			signal,
		);
		lists.push({ workflow, runs });
	}

	const lines = [`GitHub Actions runs for ${repo.owner}/${repo.repo} branch ${branch}:`];
	for (const list of lists) {
		lines.push("", `${list.workflow}:`);
		if (list.runs.length === 0) {
			lines.push("- no runs found");
			continue;
		}
		for (const run of list.runs) {
			const conclusion = run.conclusion ? `/${run.conclusion}` : "";
			lines.push(
				`- ${run.databaseId}: ${run.status}${conclusion} ${shortSha(run.headSha)} ${run.event ?? ""} created=${run.createdAt ?? ""} updated=${run.updatedAt ?? ""}`,
			);
			if (run.url) lines.push(`  ${run.url}`);
		}
	}

	return resultText(lines.join("\n"), { repo, branch, workflows: lists }, false);
}

async function executeSupervisor(
	params: GithubActionsSupervisorParamsType,
	ctx: { cwd: string },
	signal: AbortSignal | undefined,
	onUpdate?: (result: { content: Array<{ type: "text"; text: string }> }) => void,
) {
	const cwd = ctx.cwd;
	const ref = params.ref ?? (await defaultRef(cwd));
	const pollMs = Math.max(5, params.pollIntervalSeconds ?? 30) * 1000;
	const timeoutMs = Math.max(30, params.timeoutSeconds ?? 4 * 60 * 60) * 1000;
	const staleAfterMs = Math.max(30, params.staleAfterSeconds ?? 20 * 60) * 1000;
	const includeFailedLogs = params.includeFailedLogs !== false;
	const shouldDispatch = params.dispatch ?? (!params.runId && !!params.workflow);
	const started = Date.now();
	const repo = await resolveRepo(cwd, params.owner, params.repo, signal);

	let runId = params.runId === undefined ? undefined : String(params.runId);
	if (shouldDispatch) {
		runId = await dispatchWorkflow(params, cwd, ref, signal);
	}
	if (!runId) throw new Error("runId is required unless workflow dispatch is requested.");

	let lastUpdatedAt = "";
	let lastChangedAt = Date.now();
	let lastView: RunView | undefined;
	const progress: string[] = [];

	while (true) {
		if (Date.now() - started > timeoutMs) {
			throw new Error(`Timed out supervising run ${runId} after ${Math.round(timeoutMs / 1000)}s.`);
		}
		const view = await ghJson<RunView>(
			[
				"run",
				"view",
				runId,
				"--json",
				"status,conclusion,url,updatedAt,createdAt,headSha,jobs",
			],
			cwd,
			signal,
		);
		lastView = view;
		if (view.updatedAt !== lastUpdatedAt) {
			lastUpdatedAt = view.updatedAt ?? "";
			lastChangedAt = Date.now();
		}
		const staleFor = Date.now() - lastChangedAt;
		const jobSummary = summarizeJobs(view.jobs).join("; ");
		const line = `run ${runId}: ${view.status}${view.conclusion ? `/${view.conclusion}` : ""}${
			staleFor >= staleAfterMs ? ` (stale ${Math.round(staleFor / 1000)}s)` : ""
		} :: ${jobSummary}`;
		progress.push(line);
		onUpdate?.({ content: [{ type: "text", text: line }] });

		if (staleFor >= staleAfterMs && params.failOnStale) {
			throw new Error(`Run ${runId} stale for ${Math.round(staleFor / 1000)}s. ${view.url ?? ""}`);
		}
		if (view.status === "completed") break;
		await sleep(pollMs, signal);
	}

	const artifacts = await listArtifacts(repo.owner, repo.repo, runId, cwd, signal).catch(() => []);
	const nonDockerArtifacts = artifacts.filter((artifact) => !artifact.name.endsWith(".dockerbuild"));
	let downloadedArtifacts: string[] = [];
	let artifactDir: string | undefined;
	if (lastView?.conclusion === "success" && params.downloadArtifacts) {
		artifactDir = resolve(cwd, params.artifactDir ?? `github-artifacts/${runId}`);
		const names = params.artifactNames?.length
			? params.artifactNames
			: nonDockerArtifacts.length
				? nonDockerArtifacts.map((artifact) => artifact.name)
				: undefined;
		downloadedArtifacts = await downloadArtifacts(runId, names, artifactDir, cwd, signal);
	}

	const failedJobSummary = summarizeFailedJobs(lastView?.jobs);
	let logs = "";
	if (lastView?.conclusion && lastView.conclusion !== "success" && includeFailedLogs) {
		logs = await failedLogs(runId, cwd, signal).catch((err) => `Could not fetch failed logs: ${String(err)}`);
	}

	const ok = lastView?.conclusion === "success";
	const textParts = [
		`${ok ? "✅" : "❌"} GitHub Actions run ${runId}: ${lastView?.status}/${lastView?.conclusion ?? ""}`,
		lastView?.url ?? "",
		"",
		"Jobs:",
		...summarizeJobs(lastView?.jobs).map((line) => `- ${line}`),
	];
	if (artifacts.length) {
		textParts.push("", "Artifacts:", ...artifacts.map((a) => `- ${a.name} (${a.size_in_bytes ?? 0} bytes)`));
	}
	if (downloadedArtifacts.length) {
		textParts.push("", `Downloaded artifacts to ${artifactDir}:`, ...downloadedArtifacts.map((name) => `- ${name}`));
	}
	if (failedJobSummary.length) {
		textParts.push("", "Failed jobs/steps:", ...failedJobSummary.map((line) => `- ${line}`));
	}
	if (logs) {
		textParts.push("", "Failed logs (tail):", logs);
	}

	return resultText(
		textParts.filter((part) => part !== undefined).join("\n"),
		{
			runId,
			ref,
			repo,
			run: lastView,
			artifacts,
			downloadedArtifacts,
			artifactDir,
			progress: progress.slice(-50),
		},
		!ok,
	);
}

function normalize(value?: string) {
	return (value ?? "").toLowerCase().replace(/_/g, "-");
}

function prTargetArg(pr?: string | number) {
	return pr === undefined ? [] : [String(pr)];
}

async function fetchPullRequest(pr: string | number | undefined, cwd: string, signal?: AbortSignal) {
	return ghJson<PullRequestView>(
		[
			"pr",
			"view",
			...prTargetArg(pr),
			"--json",
			"url,number,state,isDraft,reviewDecision,mergeStateStatus,statusCheckRollup,headRefName,baseRefName",
		],
		cwd,
		signal,
	);
}

function checkDisplayName(check: PullRequestCheck) {
	const workflow = check.workflowName ? `${check.workflowName} / ` : "";
	return `${workflow}${check.name ?? check.context ?? check.__typename ?? "check"}`;
}

function summarizePrChecks(checks: PullRequestCheck[] = []) {
	return checks.map((check) => {
		const status = check.status ?? check.state ?? "";
		const conclusion = check.conclusion && check.conclusion !== status ? `/${check.conclusion}` : "";
		return `${checkDisplayName(check)}: ${status}${conclusion}`;
	});
}

function evaluatePullRequest(view: PullRequestView, requireApproval: boolean): PullRequestGate {
	const reasons: string[] = [];
	let blocked = false;
	let waiting = false;
	const state = normalize(view.state);
	const reviewDecision = normalize(view.reviewDecision);
	const mergeState = normalize(view.mergeStateStatus);

	if (state === "merged") return { ready: true, blocked: false, waiting: false, reasons: ["PR is already merged"], checkSummary: summarizePrChecks(view.statusCheckRollup) };
	if (state === "closed") {
		blocked = true;
		reasons.push("PR is closed");
	}
	if (view.isDraft) {
		waiting = true;
		reasons.push("PR is draft");
	}

	if (requireApproval) {
		if (reviewDecision === "approved") {
			// ready on the review axis
		} else if (reviewDecision === "changes-requested") {
			blocked = true;
			reasons.push("review changes requested");
		} else {
			waiting = true;
			reasons.push(`review pending${view.reviewDecision ? ` (${view.reviewDecision})` : ""}`);
		}
	}

	const failedConclusions = new Set(["failure", "failed", "error", "cancelled", "canceled", "timed-out", "action-required", "startup-failure"]);
	const successConclusions = new Set(["success", "skipped", "neutral"]);
	for (const check of view.statusCheckRollup ?? []) {
		const status = normalize(check.status ?? check.state);
		const conclusion = normalize(check.conclusion ?? check.state);
		if (conclusion && failedConclusions.has(conclusion)) {
			blocked = true;
			reasons.push(`${checkDisplayName(check)} ${check.conclusion ?? check.state}`);
			continue;
		}
		if (status && status !== "completed" && !successConclusions.has(status)) {
			waiting = true;
			reasons.push(`${checkDisplayName(check)} ${check.status ?? check.state}`);
			continue;
		}
		if (!conclusion || !successConclusions.has(conclusion)) {
			waiting = true;
			reasons.push(`${checkDisplayName(check)} ${check.conclusion ?? check.status ?? check.state ?? "pending"}`);
		}
	}

	if (["dirty", "behind"].includes(mergeState)) {
		blocked = true;
		reasons.push(`merge state ${view.mergeStateStatus}`);
	} else if (["unknown", "blocked", "draft"].includes(mergeState)) {
		waiting = true;
		reasons.push(`merge state ${view.mergeStateStatus}`);
	}

	return {
		ready: !blocked && !waiting,
		blocked,
		waiting: !blocked && waiting,
		reasons: reasons.length ? reasons : ["ready"],
		checkSummary: summarizePrChecks(view.statusCheckRollup),
	};
}

async function mergePullRequest(params: GithubPullRequestSupervisorParamsType, cwd: string, signal?: AbortSignal, auto = false) {
	const args = ["pr", "merge", ...prTargetArg(params.pr), auto ? "--auto" : "--rebase"];
	if (auto) args.push("--rebase");
	if (params.deleteRemoteBranch !== false) args.push("--delete-branch");
	const res = await runGh(args, cwd, signal);
	if (res.exitCode !== 0) throw new Error(`gh ${args.join(" ")} failed (${res.exitCode})\n${res.stderr || res.stdout}`);
	return (res.stdout || res.stderr).trim();
}

function parseWorktrees(text: string) {
	const entries: Array<{ worktree: string; branch?: string }> = [];
	let current: { worktree: string; branch?: string } | undefined;
	for (const line of text.split("\n")) {
		if (line.startsWith("worktree ")) {
			current = { worktree: line.slice("worktree ".length).trim() };
			entries.push(current);
		} else if (current && line.startsWith("branch ")) {
			current.branch = line.slice("branch ".length).trim().replace(/^refs\/heads\//, "");
		}
	}
	return entries;
}

async function cleanupWorktree(params: GithubPullRequestSupervisorParamsType, cwd: string) {
	if (!params.cleanupWorktree) return undefined;
	const topLevelResult = await runGit(["rev-parse", "--show-toplevel"], cwd);
	if (topLevelResult.exitCode !== 0) throw new Error(`Could not resolve git top-level for cleanup\n${topLevelResult.stderr}`);
	const target = resolve(cwd, params.worktreePath ?? topLevelResult.stdout.trim());
	const status = await runGit(["status", "--short"], target);
	if (status.exitCode !== 0) throw new Error(`Could not inspect worktree ${target}\n${status.stderr}`);
	if (status.stdout.trim()) throw new Error(`Refusing to remove dirty worktree ${target}:\n${status.stdout}`);

	const worktreeList = await runGit(["worktree", "list", "--porcelain"], cwd);
	if (worktreeList.exitCode !== 0) throw new Error(`Could not list worktrees\n${worktreeList.stderr}`);
	const entries = parseWorktrees(worktreeList.stdout);
	const main = entries[0]?.worktree;
	if (!main) throw new Error("Could not identify main worktree for cleanup.");
	if (resolve(main) === target) throw new Error(`Refusing to remove main checkout ${target}.`);
	const targetEntry = entries.find((entry) => resolve(entry.worktree) === target);
	const branch = targetEntry?.branch ?? (await runGit(["branch", "--show-current"], target)).stdout.trim();

	const remove = await runGit(["worktree", "remove", target], main);
	if (remove.exitCode !== 0) throw new Error(`git worktree remove ${target} failed\n${remove.stderr || remove.stdout}`);
	let branchDeleted = false;
	if (branch && params.deleteLocalBranch !== false) {
		const deleted = await runGit(["branch", "-d", branch], main);
		if (deleted.exitCode === 0) branchDeleted = true;
		else return { worktreeRemoved: true, branchDeleted, branch, path: target, warning: deleted.stderr || deleted.stdout };
	}
	return { worktreeRemoved: true, branchDeleted, branch, path: target };
}

async function executePullRequestSupervisor(
	params: GithubPullRequestSupervisorParamsType,
	ctx: { cwd: string },
	signal: AbortSignal | undefined,
	onUpdate?: (result: { content: Array<{ type: "text"; text: string }> }) => void,
) {
	const cwd = ctx.cwd;
	const pollMs = Math.max(5, params.pollIntervalSeconds ?? 30) * 1000;
	const timeoutMs = Math.max(30, params.timeoutSeconds ?? 2 * 60 * 60) * 1000;
	const requireApproval = params.requireApproval !== false;
	const started = Date.now();
	const progress: string[] = [];
	let autoMergeEnabled = false;
	let mergeOutput = "";
	let lastView: PullRequestView | undefined;
	let lastGate: PullRequestGate | undefined;
	let prRef = params.pr;

	while (true) {
		if (Date.now() - started > timeoutMs) {
			throw new Error(`Timed out supervising PR after ${Math.round(timeoutMs / 1000)}s.`);
		}
		const view = await fetchPullRequest(prRef, cwd, signal);
		if (prRef === undefined) prRef = view.number;
		const gate = evaluatePullRequest(view, requireApproval);
		lastView = view;
		lastGate = gate;
		const line = `PR #${view.number}: ${view.state} review=${view.reviewDecision ?? ""} merge=${view.mergeStateStatus ?? ""} ${
			gate.ready ? "ready" : gate.blocked ? "blocked" : "waiting"
		} :: ${gate.reasons.slice(0, 4).join("; ")}`;
		progress.push(line);
		onUpdate?.({ content: [{ type: "text", text: line }] });

		if (normalize(view.state) === "merged") break;
		if (gate.blocked) break;
		if (gate.ready) {
			if (params.mergeWhenReady) {
				mergeOutput = await mergePullRequest({ ...params, pr: prRef }, cwd, signal, false);
				await sleep(3000, signal);
				lastView = await fetchPullRequest(prRef, cwd, signal).catch(() => view);
			}
			break;
		}
		if (params.mergeWhenReady && params.enableAutoMerge && !autoMergeEnabled) {
			mergeOutput = await mergePullRequest({ ...params, pr: prRef }, cwd, signal, true);
			autoMergeEnabled = true;
			onUpdate?.({ content: [{ type: "text", text: `PR #${view.number}: auto-merge enabled with rebase` }] });
		}
		await sleep(pollMs, signal);
	}

	const cleanup = normalize(lastView?.state) === "merged" || normalize(lastView?.state) === "closed"
		? await cleanupWorktree(params, cwd)
		: undefined;
	const ok = normalize(lastView?.state) === "merged" || !!lastGate?.ready;
	const textParts = [
		`${ok ? "✅" : "❌"} Pull request #${lastView?.number ?? ""}: ${lastGate?.ready ? "ready" : lastGate?.blocked ? "blocked" : "waiting"}`,
		lastView?.url ?? "",
		`state=${lastView?.state ?? ""} review=${lastView?.reviewDecision ?? ""} merge=${lastView?.mergeStateStatus ?? ""}`,
		"",
		"Gate:",
		...(lastGate?.reasons ?? []).map((reason) => `- ${reason}`),
	];
	if (params.includeChecks !== false && lastGate?.checkSummary.length) {
		textParts.push("", "Checks:", ...lastGate.checkSummary.map((line) => `- ${line}`));
	}
	if (mergeOutput) textParts.push("", "Merge:", mergeOutput);
	if (autoMergeEnabled) textParts.push("", "Auto-merge enabled with rebase.");
	if (cleanup) {
		textParts.push("", "Cleanup:", `- worktree removed: ${cleanup.path}`, `- local branch ${cleanup.branchDeleted ? "deleted" : "kept"}: ${cleanup.branch ?? "unknown"}`);
		if ("warning" in cleanup && cleanup.warning) textParts.push(`- warning: ${cleanup.warning}`);
	}

	return resultText(
		textParts.join("\n"),
		{ pr: lastView, gate: lastGate, mergeOutput, autoMergeEnabled, cleanup, progress: progress.slice(-50) },
		!ok,
	);
}

export default function githubActionsSupervisor(pi: ExtensionAPI) {
	pi.registerTool({
		name: "github_actions_list_runs",
		label: "GitHub Actions Run List",
		description:
			"List recent GitHub Actions runs for one or more workflows on a branch. Uses GitHub CLI from nixpkgs when Nix is available; authentication is read from normal gh config/token.",
		promptSnippet:
			"Use github_actions_list_runs to check current/recent runs across workflows instead of ad-hoc `gh run list` bash commands.",
		promptGuidelines: [
			"Use when you need a concise snapshot of workflow status across one or more workflows.",
			"Prefer this over bash commands like `gh run list --workflow ...` because it uses the same deterministic gh invocation as github_actions_supervise.",
		],
		parameters: GithubActionsRunListParams,
		async execute(_toolCallId, params: GithubActionsRunListParamsType, signal, _onUpdate, ctx) {
			try {
				return await executeRunList(params, ctx, signal);
			} catch (err) {
				return resultText(`github_actions_list_runs failed: ${err instanceof Error ? err.message : String(err)}`, { error: String(err) }, true);
			}
		},
		renderCall(args: GithubActionsRunListParamsType, theme) {
			const workflows = args.workflows?.length ? args.workflows.join(", ") : args.workflow ?? "workflow";
			return new Text(
				theme.fg("toolTitle", theme.bold("github_actions_list_runs ")) +
					theme.fg("accent", workflows) +
					" " +
					theme.fg("muted", `(branch ${args.branch ?? "current"})`),
				0,
				0,
			);
		},
		renderResult(result, _options, theme) {
			const details = result.details as { workflows?: WorkflowRunList[]; error?: string } | undefined;
			const count = details?.workflows?.reduce((sum, list) => sum + list.runs.length, 0) ?? 0;
			return new Text(theme.fg(details?.error ? "error" : "success", `runs=${count}`), 0, 0);
		},
	});

	pi.registerTool({
		name: "github_actions_supervise",
		label: "GitHub Actions Supervisor",
		description:
			"Deterministically supervise a GitHub Actions run: optionally dispatch a workflow, poll job-level progress until terminal success/failure/timeout, summarize failed jobs/steps/logs, list artifacts, and optionally download artifacts. Uses GitHub CLI from nixpkgs when Nix is available; authentication is still read from the normal gh config/token.",
		promptSnippet:
			"Use github_actions_supervise to dispatch or supervise GitHub Actions runs with deterministic terminal gating and concise failure summaries.",
		promptGuidelines: [
			"Use when the user asks to poll GitHub Actions, wait until CI is green, or dispatch a workflow and monitor it.",
			"Prefer this over ad-hoc bash polling loops because it returns structured run/job/artifact details.",
			"If a run fails, inspect the failed job/step summary and log tail from the tool result before proposing fixes.",
		],
		parameters: GithubActionsSupervisorParams,
		async execute(_toolCallId, params: GithubActionsSupervisorParamsType, signal, onUpdate, ctx) {
			try {
				return await executeSupervisor(params, ctx, signal, onUpdate as unknown as ((result: { content: Array<{ type: "text"; text: string }> }) => void) | undefined);
			} catch (err) {
				return resultText(`github_actions_supervise failed: ${err instanceof Error ? err.message : String(err)}`, { error: String(err) }, true);
			}
		},
		renderCall(args: GithubActionsSupervisorParamsType, theme) {
			const target = args.runId ? `run ${args.runId}` : args.workflow ? `workflow ${args.workflow}` : "run";
			const mode = args.dispatch ?? (!args.runId && !!args.workflow) ? "dispatch+watch" : "watch";
			return new Text(
				theme.fg("toolTitle", theme.bold("github_actions_supervise ")) +
					theme.fg("accent", target) +
					" " +
					theme.fg("muted", `(${mode})`),
				0,
				0,
			);
		},
		renderResult(result, _options, theme) {
			const details = result.details as { runId?: string; run?: RunView; artifacts?: ArtifactInfo[] } | undefined;
			if (!details?.run) {
				const text = result.content.find((part) => part.type === "text");
				return new Text(text?.type === "text" ? text.text : "", 0, 0);
			}
			const ok = details.run.conclusion === "success";
			const artifacts = details.artifacts?.length ?? 0;
			return new Text(
				theme.fg(ok ? "success" : "error", `run=${details.runId} ${details.run.status}/${details.run.conclusion ?? ""}`) +
					theme.fg("muted", ` artifacts=${artifacts}`),
				0,
				0,
			);
		},
	});

	pi.registerTool({
		name: "github_pr_supervise",
		label: "GitHub PR Supervisor",
		description:
			"Poll a pull request until approval, GitHub Actions/status checks, and mergeability are ready; optionally rebase-merge and safely clean up the local worktree. Uses GitHub CLI from nixpkgs when Nix is available.",
		promptSnippet:
			"Use github_pr_supervise after creating/updating a PR to wait for approval and checks, then rebase-merge and clean up the worktree when requested.",
		promptGuidelines: [
			"Use after `gh pr create` or `gh pr edit` when the workflow needs to monitor PR review and CI gates.",
			"This tool never performs classic merge commits; mergeWhenReady uses `gh pr merge --rebase` and enableAutoMerge uses `--auto --rebase`.",
			"If the tool reports blocked checks or requested changes, fix the issue in the same worktree with atomic follow-up commits, push, and run the tool again.",
			"Only set cleanupWorktree after the PR is merged or closed and no more local commands need to run from that worktree.",
		],
		parameters: GithubPullRequestSupervisorParams,
		async execute(_toolCallId, params: GithubPullRequestSupervisorParamsType, signal, onUpdate, ctx) {
			try {
				return await executePullRequestSupervisor(
					params,
					ctx,
					signal,
					onUpdate as unknown as ((result: { content: Array<{ type: "text"; text: string }> }) => void) | undefined,
				);
			} catch (err) {
				return resultText(`github_pr_supervise failed: ${err instanceof Error ? err.message : String(err)}`, { error: String(err) }, true);
			}
		},
		renderCall(args: GithubPullRequestSupervisorParamsType, theme) {
			const target = args.pr === undefined ? "current PR" : `PR ${args.pr}`;
			const mode = args.mergeWhenReady ? (args.enableAutoMerge ? "auto-rebase" : "rebase") : "watch";
			return new Text(
				theme.fg("toolTitle", theme.bold("github_pr_supervise ")) +
					theme.fg("accent", target) +
					" " +
					theme.fg("muted", `(${mode})`),
				0,
				0,
			);
		},
		renderResult(result, _options, theme) {
			const details = result.details as { pr?: PullRequestView; gate?: PullRequestGate; cleanup?: unknown; error?: string } | undefined;
			if (!details?.pr || !details.gate) {
				const text = result.content.find((part) => part.type === "text");
				return new Text(text?.type === "text" ? text.text : "", 0, 0);
			}
			const ok = normalize(details.pr.state) === "merged" || details.gate.ready;
			return new Text(
				theme.fg(ok ? "success" : "error", `pr=#${details.pr.number} ${details.gate.ready ? "ready" : details.gate.blocked ? "blocked" : "waiting"}`) +
					theme.fg("muted", details.cleanup ? " cleaned" : ""),
				0,
				0,
			);
		},
	});

	pi.registerCommand("ghs", {
		description: "Supervise a GitHub Actions run: /ghs <run-id>",
		handler: async (args, ctx) => {
			const runId = (args ?? "").trim();
			if (!runId) {
				ctx.ui.notify("Usage: /ghs <run-id>", "warning");
				return;
			}
			ctx.ui.setStatus("github-actions", `Watching ${runId}...`);
			try {
				const result = await executeSupervisor({ runId, pollIntervalSeconds: 30 }, { cwd: ctx.cwd }, undefined, (update) => {
					ctx.ui.setStatus("github-actions", update.content[0]?.text ?? `Watching ${runId}...`);
				});
				ctx.ui.notify(result.content[0]?.text?.split("\n")[0] ?? "Done", result.isError ? "warning" : "info");
			} finally {
				ctx.ui.setStatus("github-actions", undefined);
			}
		},
	});
}
