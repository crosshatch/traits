#!/usr/bin/env node
import PackageJson from "../package.json" with { type: "json" }

// Keep the standalone version query independent of project and runtime setup.
if (Number.parseInt(process.versions.node, 10) < 26) {
  process.stderr.write(`Traits needs Node.js 26 or later. This is Node.js ${process.versions.node}.\n`)
  process.exitCode = 3
} else if (process.argv.length === 3 && (process.argv[2] === "--version" || process.argv[2] === "-v")) {
  process.stdout.write(`traits v${PackageJson.version}\n`)
} else {
  await import("./run.ts")
}
