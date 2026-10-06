import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { Type, type Static } from "@sinclair/typebox";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Text } from "@mariozechner/pi-tui";

const ArtifactVerifyParams = Type.Object({
	runId: Type.Optional(Type.Union([Type.String(), Type.Number()], { description: "GitHub Actions run ID to download artifacts from." })),
	artifactName: Type.Optional(Type.String({ description: "Specific artifact name to download. Defaults to first non-.dockerbuild artifact." })),
	artifactDir: Type.Optional(Type.String({ description: "Existing or download directory. Default: temp directory." })),
	imgGzPath: Type.Optional(Type.String({ description: "Local ROCKNIX-SM8550*.img.gz path to inspect instead of discovering one." })),
	tarPath: Type.Optional(Type.String({ description: "Local ROCKNIX-SM8550*.tar path to inspect instead of discovering one." })),
	expectedFatLabel: Type.Optional(Type.String({ description: "Expected ROCKNIX FAT label. Default: ROCKNIX." })),
	expectedFatBlockSize: Type.Optional(Type.Number({ description: "Expected FAT logical BLOCK_SIZE. Default: 4096." })),
	expectedStorageLabel: Type.Optional(Type.String({ description: "Reserved for future full-image/storage checks. Default: STORAGE." })),
	keepExtractedImage: Type.Optional(Type.Boolean({ description: "Keep decompressed .img for debugging. Default: false." })),
});

type ArtifactVerifyParamsType = Static<typeof ArtifactVerifyParams>;

const DeviceRecoveryParams = Type.Object({
	host: Type.Optional(Type.String({ description: "SSH host/IP for the device. Default: 192.168.1.239." })),
	sshUser: Type.Optional(Type.String({ description: "SSH user. Default: root." })),
	fastbootSerial: Type.Optional(Type.String({ description: "Optional fastboot serial to require/match." })),
	pollIntervalSeconds: Type.Optional(Type.Number({ description: "Polling interval. Default: 5." })),
	timeoutSeconds: Type.Optional(Type.Number({ description: "Overall timeout. Default: 300." })),
	waitFor: Type.Optional(
		Type.Union([
			Type.Literal("any"),
			Type.Literal("ssh"),
			Type.Literal("guest"),
			Type.Literal("portal"),
			Type.Literal("fastboot"),
		], {
			description: "Target state to wait for. Default: portal.",
		}),
	),
	expectedFlashLabel: Type.Optional(Type.String({ description: "Expected /dev/sda18 filesystem label. Default: ROCKNIX." })),
	expectedStorageLabel: Type.Optional(Type.String({ description: "Expected /dev/sda19 filesystem label. Default: STORAGE." })),
	expectedFlashBlockSize: Type.Optional(Type.Number({ description: "Expected /dev/sda18 BLOCK_SIZE. Default: 4096." })),
	checkPortal: Type.Optional(Type.Boolean({ description: "Run guest portal smoke gates when guest is up. Default: true." })),
});

type DeviceRecoveryParamsType = Static<typeof DeviceRecoveryParams>;

type CommandResult = { stdout: string; stderr: string; exitCode: number | null };

type Gate = { name: string; ok: boolean; detail: string };

function commandExists(command: string) {
	return spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0;
}

function toolResult(text: string, details?: unknown, isError = false) {
	return { content: [{ type: "text" as const, text }], details, isError };
}

function runCommand(command: string, args: string[], cwd: string, signal?: AbortSignal): Promise<CommandResult> {
	return new Promise((resolveCommand, reject) => {
		const child = spawn(command, args, { cwd, signal });
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
		child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
		child.on("error", reject);
		child.on("close", (exitCode) => resolveCommand({ stdout, stderr, exitCode }));
	});
}

function shell(script: string, cwd: string, signal?: AbortSignal): Promise<CommandResult> {
	return runCommand("bash", ["-lc", script], cwd, signal);
}

function ghInvocation(args: string[]) {
	if (process.env.GH_BIN) return { command: process.env.GH_BIN, args };
	if (commandExists("gh")) return { command: "gh", args };
	if (commandExists("nix")) return { command: "nix", args: ["shell", "nixpkgs#gh", "-c", "gh", ...args] };
	return { command: "gh", args };
}

function fastbootInvocation(args: string[]) {
	if (process.env.FASTBOOT_BIN) return { command: process.env.FASTBOOT_BIN, args };
	if (commandExists("fastboot")) return { command: "fastboot", args };
	if (commandExists("nix")) return { command: "nix", args: ["shell", "nixpkgs#android-tools", "-c", "fastboot", ...args] };
	return { command: "fastboot", args };
}

function sshInvocation(args: string[]) {
	if (process.env.SSH_BIN) return { command: process.env.SSH_BIN, args };
	return { command: "ssh", args };
}

async function runGh(args: string[], cwd: string, signal?: AbortSignal) {
	const inv = ghInvocation(args);
	return runCommand(inv.command, inv.args, cwd, signal);
}

async function runFastboot(args: string[], cwd: string, signal?: AbortSignal) {
	const inv = fastbootInvocation(args);
	return runCommand(inv.command, inv.args, cwd, signal);
}

async function runSsh(host: string, user: string, script: string, cwd: string, signal?: AbortSignal) {
	const inv = sshInvocation([
		"-o",
		"StrictHostKeyChecking=no",
		"-o",
		"BatchMode=yes",
		"-o",
		"ConnectTimeout=5",
		`${user}@${host}`,
		"bash -s",
	]);
	return new Promise<CommandResult>((resolveCommand, reject) => {
		const child = spawn(inv.command, inv.args, { cwd, signal });
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
		child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
		child.on("error", reject);
		child.on("close", (exitCode) => resolveCommand({ stdout, stderr, exitCode }));
		child.stdin.end(script);
	});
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

function walkFiles(dir: string): string[] {
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		const st = statSync(path);
		if (st.isDirectory()) out.push(...walkFiles(path));
		else out.push(path);
	}
	return out;
}

function parseKeyValueLine(line: string) {
	const values: Record<string, string> = {};
	for (const match of line.matchAll(/([A-Z0-9_]+)="?([^"\s]+)"?/g)) {
		values[match[1]] = match[2];
	}
	return values;
}

async function downloadRunArtifact(runId: string, artifactName: string | undefined, artifactDir: string, cwd: string, signal?: AbortSignal) {
	mkdirSync(artifactDir, { recursive: true });
	if (artifactName) {
		const res = await runGh(["run", "download", runId, "-n", artifactName, "-D", artifactDir], cwd, signal);
		if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout);
		return artifactName;
	}
	const api = await runGh(["api", `repos/:owner/:repo/actions/runs/${runId}/artifacts`], cwd, signal);
	if (api.exitCode !== 0) throw new Error(api.stderr || api.stdout);
	const artifacts = JSON.parse(api.stdout).artifacts as Array<{ name: string; size_in_bytes: number }>;
	const chosen = artifacts.find((a) => !a.name.endsWith(".dockerbuild"))?.name;
	if (!chosen) throw new Error("No non-.dockerbuild artifact found for run.");
	const res = await runGh(["run", "download", runId, "-n", chosen, "-D", artifactDir], cwd, signal);
	if (res.exitCode !== 0) throw new Error(res.stderr || res.stdout);
	return chosen;
}

async function verifyArtifact(params: ArtifactVerifyParamsType, cwd: string, signal?: AbortSignal) {
	const gates: Gate[] = [];
	const workDir = resolve(cwd, params.artifactDir ?? mkdtempSync(join(tmpdir(), "rocknix-artifact-")));
	let downloadedArtifact: string | undefined;
	if (params.runId !== undefined) {
		downloadedArtifact = await downloadRunArtifact(String(params.runId), params.artifactName, workDir, cwd, signal);
	}
	const files = walkFiles(workDir);
	const imgGzPath = params.imgGzPath ? resolve(cwd, params.imgGzPath) : files.find((f) => /ROCKNIX-SM8550.*\.img\.gz$/.test(f));
	const tarPath = params.tarPath ? resolve(cwd, params.tarPath) : files.find((f) => /ROCKNIX-SM8550.*\.tar$/.test(f));
	const expectedFatLabel = params.expectedFatLabel ?? "ROCKNIX";
	const expectedFatBlockSize = String(params.expectedFatBlockSize ?? 4096);

	let fatInfo: Record<string, string> | undefined;
	let imagePath: string | undefined;
	if (!imgGzPath || !existsSync(imgGzPath)) {
		gates.push({ name: "image-present", ok: false, detail: `No ROCKNIX-SM8550*.img.gz found under ${workDir}` });
	} else {
		imagePath = join(workDir, `${basename(imgGzPath).replace(/\.gz$/, "")}.verify.img`);
		const script = `set -euo pipefail
rm -f ${JSON.stringify(imagePath)}
gzip -dc ${JSON.stringify(imgGzPath)} > ${JSON.stringify(imagePath)}
start=$(fdisk -l ${JSON.stringify(imagePath)} | awk '$1 ~ /1$/ { if ($2 == "*") print $3; else print $2; exit }')
[ -n "$start" ]
offset=$((start * 512))
blkid -p -O "$offset" ${JSON.stringify(imagePath)}
printf 'PARTITION_START=%s\nPARTITION_OFFSET=%s\n' "$start" "$offset"`;
		const res = await shell(script, cwd, signal);
		if (res.exitCode !== 0) {
			gates.push({ name: "image-fat-blkid", ok: false, detail: (res.stderr || res.stdout).slice(0, 2000) });
		} else {
			const blkidLine = res.stdout.split("\n").find((line) => line.includes("TYPE=\"vfat\"")) ?? "";
			fatInfo = parseKeyValueLine(blkidLine);
			gates.push({ name: "image-present", ok: true, detail: imgGzPath });
			gates.push({ name: "fat-label", ok: fatInfo.LABEL === expectedFatLabel, detail: `LABEL=${fatInfo.LABEL ?? "missing"}` });
			gates.push({ name: "fat-block-size", ok: fatInfo.BLOCK_SIZE === expectedFatBlockSize, detail: `BLOCK_SIZE=${fatInfo.BLOCK_SIZE ?? "missing"}` });
		}
		if (!params.keepExtractedImage && imagePath) await shell(`rm -f ${JSON.stringify(imagePath)}`, cwd, signal).catch(() => undefined);
	}

	let tarChecks: Record<string, string> = {};
	if (!tarPath || !existsSync(tarPath)) {
		gates.push({ name: "tar-present", ok: false, detail: `No ROCKNIX-SM8550*.tar found under ${workDir}` });
	} else {
		const extractDir = join(workDir, "verify-tar");
		const script = `set -euo pipefail
rm -rf ${JSON.stringify(extractDir)}
mkdir -p ${JSON.stringify(extractDir)}
tar -tf ${JSON.stringify(tarPath)} | grep -E '/target/(KERNEL|SYSTEM|KERNEL[.]md5|SYSTEM[.]md5)$' > ${JSON.stringify(join(extractDir, "members.txt"))}
tar -xf ${JSON.stringify(tarPath)} -C ${JSON.stringify(extractDir)} $(cat ${JSON.stringify(join(extractDir, "members.txt"))})
target=$(find ${JSON.stringify(extractDir)} -type d -path '*/target' | head -1)
[ -n "$target" ]
md5sum "$target/KERNEL" "$target/SYSTEM"
cat "$target/KERNEL.md5" "$target/SYSTEM.md5"`;
		const res = await shell(script, cwd, signal);
		if (res.exitCode !== 0) {
			gates.push({ name: "tar-md5", ok: false, detail: (res.stderr || res.stdout).slice(0, 2000) });
		} else {
			const lines = res.stdout.trim().split("\n");
			const kernelActual = lines.find((line) => line.includes("/KERNEL"))?.split(/\s+/)[0] ?? "";
			const systemActual = lines.find((line) => line.includes("/SYSTEM"))?.split(/\s+/)[0] ?? "";
			const kernelExpected = lines.find((line) => line.includes("target/KERNEL"))?.split(/\s+/)[0] ?? "";
			const systemExpected = lines.find((line) => line.includes("target/SYSTEM"))?.split(/\s+/)[0] ?? "";
			tarChecks = { kernelActual, kernelExpected, systemActual, systemExpected };
			gates.push({ name: "tar-present", ok: true, detail: tarPath });
			gates.push({ name: "kernel-md5", ok: kernelActual === kernelExpected && !!kernelActual, detail: `${kernelActual} expected ${kernelExpected}` });
			gates.push({ name: "system-md5", ok: systemActual === systemExpected && !!systemActual, detail: `${systemActual} expected ${systemExpected}` });
		}
	}
	const ok = gates.every((g) => g.ok);
	const text = [
		`${ok ? "✅" : "❌"} rocknix_artifact_verify ${ok ? "passed" : "failed"}`,
		`workDir: ${workDir}`,
		downloadedArtifact ? `downloadedArtifact: ${downloadedArtifact}` : undefined,
		"",
		...gates.map((g) => `${g.ok ? "✅" : "❌"} ${g.name}: ${g.detail}`),
	].filter(Boolean).join("\n");
	return toolResult(text, { ok, gates, workDir, downloadedArtifact, imgGzPath, tarPath, fatInfo, tarChecks }, !ok);
}

function parseBlk(line: string) {
	return parseKeyValueLine(line);
}

async function observeDevice(params: DeviceRecoveryParamsType, cwd: string, signal?: AbortSignal) {
	const host = params.host ?? "192.168.1.239";
	const user = params.sshUser ?? "root";
	const expectedFlashLabel = params.expectedFlashLabel ?? "ROCKNIX";
	const expectedStorageLabel = params.expectedStorageLabel ?? "STORAGE";
	const expectedFlashBlockSize = String(params.expectedFlashBlockSize ?? 4096);

	const fastboot = await runFastboot(["devices", "-l"], cwd, signal).catch((err) => ({ stdout: "", stderr: String(err), exitCode: 127 }));
	const fastbootLines = fastboot.stdout.trim().split("\n").filter(Boolean);
	const fastbootPresent = fastbootLines.length > 0 && (!params.fastbootSerial || fastbootLines.some((line) => line.includes(params.fastbootSerial ?? "")));

	const hostScript = `set -u
printf 'CMDLINE=%s\n' "$(cat /proc/cmdline 2>/dev/null || true)"
printf 'SYSTEM_RUNNING=%s\n' "$(systemctl is-system-running 2>/dev/null || true)"
printf 'FAILED_SYSTEM=%s\n' "$(systemctl --failed --no-legend --plain 2>/dev/null | wc -l | tr -d ' ')"
blkid /dev/sda18 /dev/sda19 2>/dev/null | sed 's/^/BLKID=/' || true
mount | grep -E ' /flash | /storage ' | sed 's/^/MOUNT=/' || true
systemctl is-active rocknix-guest.service 2>/dev/null | sed 's/^/GUEST_ACTIVE=/' || true
pgrep -f '/run/current-system/systemd/lib/systemd/systemd$' | head -1 | sed 's/^/GUEST_INIT=/' || true
`;
	const ssh = await runSsh(host, user, hostScript, cwd, signal).catch((err) => ({ stdout: "", stderr: String(err), exitCode: 255 }));
	const sshPresent = ssh.exitCode === 0;

	const gates: Gate[] = [];
	let state = fastbootPresent ? "fastboot" : "unknown";
	let hostFacts: Record<string, string | string[]> = {};
	let portalFacts: Record<string, string> = {};

	if (sshPresent) {
		state = "ssh";
		const lines = ssh.stdout.trim().split("\n").filter(Boolean);
		const blkLines = lines.filter((line) => line.startsWith("BLKID=")).map((line) => line.slice(6));
		const mountLines = lines.filter((line) => line.startsWith("MOUNT=")).map((line) => line.slice(6));
		for (const line of lines) {
			const idx = line.indexOf("=");
			if (idx > 0 && !line.startsWith("BLKID=") && !line.startsWith("MOUNT=")) hostFacts[line.slice(0, idx)] = line.slice(idx + 1);
		}
		hostFacts.BLKID = blkLines;
		hostFacts.MOUNT = mountLines;
		const flash = parseBlk(blkLines.find((line) => line.includes("/dev/sda18")) ?? "");
		const storage = parseBlk(blkLines.find((line) => line.includes("/dev/sda19")) ?? "");
		gates.push({ name: "ssh", ok: true, detail: `${user}@${host}` });
		gates.push({ name: "host-running", ok: hostFacts.SYSTEM_RUNNING === "running", detail: String(hostFacts.SYSTEM_RUNNING ?? "missing") });
		gates.push({ name: "host-failed-units", ok: hostFacts.FAILED_SYSTEM === "0", detail: String(hostFacts.FAILED_SYSTEM ?? "missing") });
		gates.push({ name: "flash-label", ok: flash.LABEL === expectedFlashLabel, detail: `LABEL=${flash.LABEL ?? "missing"}` });
		gates.push({ name: "flash-block-size", ok: flash.BLOCK_SIZE === expectedFlashBlockSize, detail: `BLOCK_SIZE=${flash.BLOCK_SIZE ?? "missing"}` });
		gates.push({ name: "storage-label", ok: storage.LABEL === expectedStorageLabel, detail: `LABEL=${storage.LABEL ?? "missing"}` });
		if (hostFacts.GUEST_ACTIVE === "active") state = "guest";

		if ((params.checkPortal ?? true) && hostFacts.GUEST_INIT) {
			const portalScript = `set -euo pipefail
GUEST_INIT=${hostFacts.GUEST_INIT}
nsenter -t "$GUEST_INIT" -m -u -i -n -p -F -- /bin/sh <<'INNER'
export PATH=/run/current-system/sw/bin:/run/current-system/sw/sbin:/usr/bin:/bin
export XDG_RUNTIME_DIR=/run/user/0
export DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/0/bus
printf 'PORTAL_BOOTSTRAP=%s\n' "$(systemctl is-active main-space-portal-bootstrap.service 2>/dev/null || true)"
printf 'FAILED_GUEST_SYSTEM=%s\n' "$(systemctl --failed --no-legend --plain 2>/dev/null | wc -l | tr -d ' ')"
printf 'FAILED_GUEST_USER=%s\n' "$(systemctl --user --failed --no-legend --plain 2>/dev/null | wc -l | tr -d ' ')"
systemctl --user show-environment 2>/dev/null | grep -E '^(WAYLAND_DISPLAY|SWAYSOCK|XDG_CURRENT_DESKTOP|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS)=' | sed 's/^/ENV=/' || true
(timeout 10 busctl --user call org.freedesktop.portal.Desktop /org/freedesktop/portal/desktop org.freedesktop.portal.Settings Read ss org.freedesktop.appearance color-scheme 2>&1 || true) | sed 's/^/SETTINGS_READ=/'
INNER
`;
			const portal = await runSsh(host, user, portalScript, cwd, signal).catch((err) => ({ stdout: "", stderr: String(err), exitCode: 255 }));
			if (portal.exitCode === 0) {
				for (const line of portal.stdout.trim().split("\n").filter(Boolean)) {
					const idx = line.indexOf("=");
					if (idx > 0) portalFacts[line.slice(0, idx)] = line.slice(idx + 1);
				}
				const envText = portal.stdout.split("\n").filter((line) => line.startsWith("ENV=")).join("\n");
				gates.push({ name: "portal-bootstrap", ok: portalFacts.PORTAL_BOOTSTRAP === "active", detail: portalFacts.PORTAL_BOOTSTRAP ?? "missing" });
				gates.push({ name: "guest-system-failed-units", ok: portalFacts.FAILED_GUEST_SYSTEM === "0", detail: portalFacts.FAILED_GUEST_SYSTEM ?? "missing" });
				gates.push({ name: "guest-user-failed-units", ok: portalFacts.FAILED_GUEST_USER === "0", detail: portalFacts.FAILED_GUEST_USER ?? "missing" });
				gates.push({ name: "portal-env", ok: /WAYLAND_DISPLAY=/.test(envText) && /SWAYSOCK=/.test(envText) && /XDG_CURRENT_DESKTOP=/.test(envText), detail: envText || "missing" });
				gates.push({ name: "settings-read", ok: (portalFacts.SETTINGS_READ ?? "").startsWith("v v u"), detail: portalFacts.SETTINGS_READ ?? "missing" });
				if (gates.find((g) => g.name === "settings-read")?.ok) state = "portal";
			} else {
				gates.push({ name: "portal-check", ok: false, detail: portal.stderr || portal.stdout });
			}
		}
	} else {
		gates.push({ name: "ssh", ok: false, detail: ssh.stderr || "not reachable" });
	}

	return { state, fastbootPresent, fastbootLines, sshPresent, hostFacts, portalFacts, gates };
}

function stateMeets(state: string, waitFor: string) {
	if (waitFor === "any") return state !== "unknown";
	if (waitFor === "fastboot") return state === "fastboot";
	if (waitFor === "ssh") return ["ssh", "guest", "portal"].includes(state);
	if (waitFor === "guest") return ["guest", "portal"].includes(state);
	if (waitFor === "portal") return state === "portal";
	return false;
}

async function superviseDevice(params: DeviceRecoveryParamsType, cwd: string, signal?: AbortSignal, onUpdate?: (r: { content: Array<{ type: "text"; text: string }> }) => void) {
	const waitFor = params.waitFor ?? "portal";
	const pollMs = Math.max(2, params.pollIntervalSeconds ?? 5) * 1000;
	const timeoutMs = Math.max(5, params.timeoutSeconds ?? 300) * 1000;
	const started = Date.now();
	let obs = await observeDevice(params, cwd, signal);
	while (!stateMeets(obs.state, waitFor) && Date.now() - started < timeoutMs) {
		onUpdate?.({ content: [{ type: "text", text: `state=${obs.state}; waiting for ${waitFor}` }] });
		await sleep(pollMs, signal);
		obs = await observeDevice(params, cwd, signal);
	}
	const met = stateMeets(obs.state, waitFor);
	const ok = met && obs.gates.every((g) => g.ok);
	const text = [
		`${ok ? "✅" : "❌"} device_recovery_supervise state=${obs.state} waitFor=${waitFor}${met ? "" : " (timeout)"}`,
		obs.fastbootPresent ? `fastboot: ${obs.fastbootLines.join(" | ")}` : "fastboot: absent",
		obs.sshPresent ? "ssh: reachable" : "ssh: unreachable",
		"",
		...obs.gates.map((g) => `${g.ok ? "✅" : "❌"} ${g.name}: ${g.detail}`),
	].join("\n");
	return toolResult(text, { ok, waitFor, ...obs }, !ok);
}

export default function rocknixRecoveryTools(pi: ExtensionAPI) {
	pi.registerTool({
		name: "rocknix_artifact_verify",
		label: "ROCKNIX Artifact Verify",
		description:
			"Verify a ROCKNIX SM8550 GitHub Actions artifact or local artifact paths. Checks ROCKNIX FAT label/logical sector size and KERNEL/SYSTEM md5s. Can download artifacts from a run ID using gh.",
		parameters: ArtifactVerifyParams,
		async execute(_toolCallId, params: ArtifactVerifyParamsType, signal, _onUpdate, ctx) {
			try {
				return await verifyArtifact(params, ctx.cwd, signal);
			} catch (err) {
				return toolResult(`rocknix_artifact_verify failed: ${err instanceof Error ? err.message : String(err)}`, { error: String(err) }, true);
			}
		},
		renderCall(args: ArtifactVerifyParamsType, theme) {
			const target = args.runId ? `run ${args.runId}` : args.imgGzPath || args.tarPath || "artifact";
			return new Text(theme.fg("toolTitle", theme.bold("rocknix_artifact_verify ")) + theme.fg("accent", String(target)), 0, 0);
		},
		renderResult(result, _options, theme) {
			const details = result.details as { ok?: boolean; gates?: Gate[] } | undefined;
			if (!details) return new Text(result.content[0]?.text ?? "", 0, 0);
			const failed = details.gates?.filter((g) => !g.ok).length ?? 0;
			return new Text(theme.fg(details.ok ? "success" : "error", `${details.ok ? "passed" : "failed"} failed_gates=${failed}`), 0, 0);
		},
	});

	pi.registerTool({
		name: "device_recovery_supervise",
		label: "Device Recovery Supervisor",
		description:
			"Observe and gate a ROCKNIX SM8550/Sobo recovery boot without destructive writes. Detects fastboot vs SSH, verifies /flash and /storage labels/block size, guest status, portal env, Settings.Read, and failed units.",
		parameters: DeviceRecoveryParams,
		async execute(_toolCallId, params: DeviceRecoveryParamsType, signal, onUpdate, ctx) {
			try {
				return await superviseDevice(params, ctx.cwd, signal, onUpdate);
			} catch (err) {
				return toolResult(`device_recovery_supervise failed: ${err instanceof Error ? err.message : String(err)}`, { error: String(err) }, true);
			}
		},
		renderCall(args: DeviceRecoveryParamsType, theme) {
			const host = args.host ?? "192.168.1.239";
			return new Text(theme.fg("toolTitle", theme.bold("device_recovery_supervise ")) + theme.fg("accent", host), 0, 0);
		},
		renderResult(result, _options, theme) {
			const details = result.details as { ok?: boolean; state?: string; gates?: Gate[] } | undefined;
			if (!details) return new Text(result.content[0]?.text ?? "", 0, 0);
			const failed = details.gates?.filter((g) => !g.ok).length ?? 0;
			return new Text(theme.fg(details.ok ? "success" : "error", `state=${details.state} failed_gates=${failed}`), 0, 0);
		},
	});
}
