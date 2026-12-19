import { stripVTControlCharacters } from "node:util"

import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { type Cause, Console, Effect, Queue, Stdio, String, Terminal } from "effect"
import { TerminalCapabilities } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"

import * as Cli from "../Cli/Cli.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { TraitsEnv } from "../TraitsEnv.ts"
import * as Registry from "./Registry.ts"

const start = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
  const lines: Array<string> = []
  const record = (text: string) => {
    lines.push(String.trim(stripVTControlCharacters(text)))
  }
  let lookups = 0
  // Close input so evaluate stops at its first prompt.
  const input = yield* Queue.unbounded<Terminal.UserInput, Cause.Done>()
  yield* Queue.end(input)
  const result = yield* Cli.run.pipe(
    Effect.provideService(Console.Console, { ...console, error: record, log: record }),
    Effect.provideService(
      Terminal.Terminal,
      Terminal.make({
        columns: Effect.succeed(100),
        rows: Effect.succeed(24),
        size: Effect.die("unused"),
        readLine: Effect.die("unused"),
        readInput: Effect.succeed(input),
        display: (text) => Effect.sync(() => record(text))
      })
    ),
    Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
      canPrompt: true,
      canAnimate: false,
      canColor: false
    }),
    Effect.provideService(TraitsEnv, {
      ci: false,
      doNotTrack: true,
      telemetryDebug: false,
      homeDirectory: "/tmp",
      homeSource: "temporary",
      telemetrySettingsPath: "/tmp/unused"
    }),
    Effect.provide([
      Stdio.layerTest({ args: Effect.succeed(args) }),
      Registry.layer(() => {
        lookups++
        return Response.json({ version: "999.0.0" })
      }),
      DefaultSegmenter.layer,
      Digest.layerWebCrypto,
      SecureRandom.layerWebCrypto
    ]),
    Effect.provide(NodeServices.layer),
    Effect.result
  )
  assert.strictEqual(lookups, 1)
  assert.match(lines[0]!, /^Warning: Traits update available .*999\.0\.0/u)
  return { lines, result }
})

describe("command startup", () => {
  it.effect("warns before the budget prompt", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start(["evaluate"])
      assert.strictEqual(result._tag, "Failure")
      assert.include(lines[1]!, "Budget for this evaluation")
    })
  )

  it.effect("warns before nested commands produce output", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start(["telemetry", "status"])
      assert.strictEqual(result._tag, "Success")
      assert.include(lines[1]!, "Telemetry is off")
    })
  )
})
