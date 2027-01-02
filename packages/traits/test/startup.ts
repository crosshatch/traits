import assert from "node:assert/strict"
// oxlint-disable-next-line effecttsgo/node-builtin-import -- The startup probe times the CLI as a separate process.
import { spawnSync } from "node:child_process"
// oxlint-disable-next-line effecttsgo/node-builtin-import -- The files that process loaded are read between runs.
import { readFileSync } from "node:fs"

import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Arr from "effect/Array"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Num from "effect/Number"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as Str from "effect/String"

import * as TempRepo from "./TempRepo.ts"
import { marker } from "./workers/OfflineProvider.ts"

const heavy = /\/node_modules\/(?<name>gpt-tokenizer|oxc-parser|@effect\/ai-(?:openai|cloudflare|openrouter))\//gu

/** The heavy dependencies in a loaded file: the one it belongs to, or those bundled into it, whose modules each follow a comment with their path. */
const dependencies = (loaded: string) => {
  if (loaded === "registry") {
    return [loaded]
  }
  return pipe(
    Str.split(readFileSync(new URL(loaded), "utf8"), "\n"),
    Arr.filter(Str.startsWith("// ")),
    Arr.prepend(loaded),
    Arr.join("\n"),
    (paths) => Arr.map([...Str.matchAll(paths, heavy)], (match) => match.groups!.name!)
  )
}

// Run after building. Exercise the published entry point in fresh processes with no network or real credentials.
Effect.gen(function* () {
  const path = yield* Path.Path
  const cli = yield* path.fromFileUrl(new URL("../dist/bin/traits.js", import.meta.url))
  const probe = new URL("../dist/test/workers/StartupProbe.js", import.meta.url).href
  const cwd = yield* TempRepo.make({
    "traits/example.trait": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n",
    "traits.json": '{"models":{"decision":"openai/example"},"include":["*.ts"]}',
    ...Record.fromEntries(Arr.makeBy(100, (i) => [`a${i}.ts`, `export const bad = ${i}\n`]))
  })
  const env = {
    PATH: yield* Config.String("PATH"),
    HOME: cwd,
    USERPROFILE: cwd,
    CI: "true",
    DO_NOT_TRACK: "1",
    OPENAI_API_KEY: "test"
  }
  const check = ["check"]
  const run = (args: ReadonlyArray<string>, requests = 0) => {
    const start = performance.now()
    const result = spawnSync(process.execPath, ["--import", probe, cli, ...args], {
      cwd,
      env,
      encoding: "utf8",
      timeout: 15000
    })
    const elapsed = Math.round(performance.now() - start)
    assert.equal(result.status, args === check ? 1 : 0, result.stderr)
    assert.equal(Str.split(result.stderr, marker).length - 1, requests)
    const stats = /peak=(?<peak>\d+) loaded=(?<loaded>.*)/u.exec(result.stderr)
    assert.ok(stats?.groups)
    const loaded = pipe(
      Str.split(stats.groups.loaded!, ","),
      Arr.filter(Str.isNonEmpty),
      Arr.flatMap(dependencies),
      Arr.dedupe,
      Arr.join(",")
    )
    assert.doesNotMatch(loaded, /cloudflare|openrouter/u)
    if (requests === 0) {
      assert.doesNotMatch(loaded, /gpt-tokenizer|oxc-parser|openai/u)
    } else {
      assert.match(loaded, /gpt-tokenizer/u)
      assert.match(loaded, /oxc-parser/u)
    }
    if (args !== check) {
      assert.equal(loaded, "")
    }
    return { elapsed, peakMiB: Math.round(Number(stats.groups.peak) / 1024) }
  }

  run(check, 100)
  for (const args of [["--version"], ["--help"], check]) {
    const samples = Array.from({ length: 5 }, () => run(args))
    const median = (key: "elapsed" | "peakMiB") =>
      Arr.sort(
        Arr.map(samples, (sample) => sample[key]),
        Num.Order
      )[2]
    process.stdout.write(`${args[0]}  ${median("elapsed")} ms  ${median("peakMiB")} MiB peak RSS\n`)
  }
}).pipe(Effect.scoped, Effect.provide(NodeServices.layer), NodeRuntime.runMain)
