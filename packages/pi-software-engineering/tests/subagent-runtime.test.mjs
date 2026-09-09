import { test } from "node:test"
import { strict as assert } from "node:assert"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

const ROOT = resolve(import.meta.dirname, "..")

test("bundled subagent runner starts without a host or global TypeScript loader", () => {
  const temporary = mkdtempSync(join(tmpdir(), "se-subagent-runtime-"))
  try {
    const installation = join(temporary, "installation")
    mkdirSync(installation)
    // Test the archive users receive, not dependencies left over in the checkout.
    const [packed] = JSON.parse(execFileSync("npm", [
      "pack", "--ignore-scripts", "--json", "--pack-destination", temporary,
    ], { cwd: ROOT, encoding: "utf8", timeout: 30_000 }))
    execFileSync("tar", [
      "--extract", "--gzip", "--file", join(temporary, packed.filename),
      "--directory", installation, "--strip-components=1", "--no-same-owner",
    ], { timeout: 30_000 })
    const subagents = join(installation, "node_modules/pi-subagents")
    const requireFromSubagents = createRequire(join(subagents, "src/extension/index.ts"))
    const loader = join(dirname(requireFromSubagents.resolve("jiti/package.json")), "lib/jiti-cli.mjs")
    const runner = join(subagents, "src/runs/background/subagent-runner.ts")
    const resultPath = join(temporary, "result.json")
    const asyncDir = join(temporary, "run")
    const configPath = join(temporary, "config.json")
    // No model calls: this checks the actual runner's startup and completion protocol.
    writeFileSync(configPath, JSON.stringify({
      id: "runtime-startup",
      steps: [],
      resultPath,
      cwd: installation,
      placeholder: "",
      asyncDir,
      share: false,
    }))
    execFileSync(process.execPath, [loader, runner, configPath], {
      cwd: installation,
      env: { ...process.env, HOME: temporary, NODE_PATH: "", JITI_CACHE: "false" },
      timeout: 30_000,
      stdio: "pipe",
    })
    const result = JSON.parse(readFileSync(resultPath, "utf8"))
    assert.equal(result.success, true)
    assert.equal(result.state, "complete")
    assert.equal(result.exitCode, 0)
    assert.equal(JSON.parse(readFileSync(join(asyncDir, "status.json"), "utf8")).state, "complete")
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
})
