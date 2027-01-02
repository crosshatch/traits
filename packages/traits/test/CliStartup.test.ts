import { stripVTControlCharacters } from "node:util"

import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import type * as Cause from "effect/Cause"
import * as TerminalCapabilities from "effect/cli/TerminalCapabilities"
import * as Console from "effect/Console"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as Queue from "effect/Queue"
import * as Runtime from "effect/Runtime"
import * as Stdio from "effect/Stdio"
import * as String from "effect/String"
import * as Terminal from "effect/Terminal"
import * as Tracer from "effect/Tracer"

import * as Cli from "../Cli/Cli.ts"
import { DatabaseProvider } from "../Database/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { TraitsEnv } from "../TraitsEnv.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Registry from "./Registry.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

const terminal = (input: Queue.Queue<Terminal.UserInput, Cause.Done>, record: (text: string) => void) =>
  Terminal.make({
    columns: Effect.succeed(100),
    rows: Effect.succeed(24),
    size: Effect.die("unused"),
    readLine: Effect.die("unused"),
    readInput: Effect.succeed(input),
    display: (text) => Effect.sync(() => record(text))
  })

const start = Effect.fnUntraced(function* ({
  args,
  canPrompt,
  files = {}
}: {
  readonly args: ReadonlyArray<string>
  readonly canPrompt: boolean
  readonly files?: Record<string, string>
}) {
  const path = yield* Path.Path
  const root = yield* TempRepo.make(files)
  const lines: Array<string> = []
  const record = (text: string) => {
    lines.push(pipe(text, stripVTControlCharacters, String.trim))
  }
  let lookups = 0
  // Close input so check stops at its first prompt.
  const input = yield* Queue.unbounded<Terminal.UserInput, Cause.Done>()
  yield* Queue.end(input)
  const spans: Array<Tracer.NativeSpan> = []
  const tracer = Tracer.make({
    span(options) {
      const span = new Tracer.NativeSpan(options)
      spans.push(span)
      return span
    }
  })
  const result = yield* Cli.run.pipe(
    Effect.provide(UpdateNotice.layer),
    Effect.provideService(DatabaseProvider, LocalDatabase.layerFromGitRoot),
    Effect.provideService(Tracer.Tracer, tracer),
    Effect.provideService(Console.Console, { ...console, error: record, log: record }),
    Effect.provideService(Terminal.Terminal, terminal(input, record)),
    Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
      canPrompt,
      canAnimate: false,
      canColor: false
    }),
    Effect.provideService(TraitsEnv, {
      ci: false,
      sandbox: undefined,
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
      SecureRandom.layerWebCrypto,
      TestUserDirectories.layer
    ]),
    // Work in an empty repository, so that the checkout running the tests is left alone.
    Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) }),
    Effect.provide(NodeServices.layer),
    Effect.exit
  )
  assert.strictEqual(lookups, 1)
  assert.match(lines[0]!, /^Warning: Traits update available .*999\.0\.0/u)
  const invocation = Array.filter(spans, (span) => span.name === "Cli.run")
  assert.lengthOf(invocation, 1)
  assert.strictEqual(invocation[0]!.status._tag, "Ended")
  return { lines, result, root }
}, Effect.provide(NodeServices.layer))

const configured = {
  "traits.json": '{"models":{"decision":"openai/gpt"}}',
  ".env": "OPENAI_API_KEY=test",
  ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n"
}

describe("command startup", () => {
  it.effect("reports missing configuration", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["check"], canPrompt: true })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(lines, "\n"), "traits.json")
    })
  )

  it.effect("checks traits and the agent a review needs before checking", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({
        args: ["check", "--review"],
        canPrompt: true,
        files: {
          ...configured,
          "traits/broken.trait": "missing frontmatter"
        }
      })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
      const output = Array.join(lines, "\n")
      assert.include(output, "traits/broken.trait")
      assert.include(output, "Reviewing suspicions needs an agent")
    })
  )

  const shared = "node_modules/dep/traits/shared.trait"
  const pendingRulings = `{"node_modules/dep/traits":{"shared":"y:${String.repeat("0", 64)}"}}`
  const pendingFiles = {
    ...configured,
    "traits-lock.json": pendingRulings,
    ".gitignore": `${configured[".gitignore"]}node_modules/\n`,
    [shared]: '---\nname: shared\npath: "**/*.rs"\npurpose: Explain why.\nassertion: Check this.\n---\n'
  }

  it.effect("fails a frozen check, and reports the status, while a trait from outside the project awaits review", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const frozen = yield* start({ args: ["check", "--frozen"], canPrompt: true, files: pendingFiles })
      Runtime.defaultTeardown(frozen.result, (code) => assert.strictEqual(code, 3))
      const output = Array.join(frozen.lines, "\n")
      assert.include(output, `await review: ${shared}`)
      const kept = yield* fs.readFileString(path.join(frozen.root, "traits-lock.json"))
      assert.strictEqual(kept, pendingRulings)

      const status = yield* start({ args: ["acquired", "status"], canPrompt: false, files: pendingFiles })
      assert.isTrue(Exit.isSuccess(status.result))
      assert.include(
        status.lines,
        "0 enabled, 0 disabled, 1 pending, 0 unreadable, 0 removed. Ask your agent to review them, or rule on each with `traits acquired enable` or `disable`."
      )
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("disables and enables a trait from outside the project, and refuses one of the project's own", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const disabled = yield* start({ args: ["acquired", "disable", shared], canPrompt: false, files: pendingFiles })
      assert.isTrue(Exit.isSuccess(disabled.result))
      assert.include(disabled.lines, `Disabled ${shared}, so it is not checked against. Commit traits-lock.json.`)
      const turned = yield* fs.readFileString(path.join(disabled.root, "traits-lock.json"))
      assert.match(turned, /"node_modules\/dep\/traits": \{\n {4}"shared": "n:/u)
      const enabled = yield* start({ args: ["acquired", "enable", shared], canPrompt: false, files: pendingFiles })
      assert.isTrue(Exit.isSuccess(enabled.result))
      assert.include(Array.join(enabled.lines, "\n"), `Enabled ${shared}.`)
      const own = yield* start({
        args: ["acquired", "enable", "traits/example.trait"],
        canPrompt: false,
        files: pendingFiles
      })
      Runtime.defaultTeardown(own.result, (code) => assert.notStrictEqual(code, 0))
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("reports broken storage", () =>
    Effect.gen(function* () {
      const pruned = yield* start({
        args: ["prune", "--dry-run"],
        canPrompt: false,
        files: { "traits.sqlite": "broken", "traits.json": configured["traits.json"], "a.ts": "" }
      })
      Runtime.defaultTeardown(pruned.result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(pruned.lines, "\n"), "Cannot access the Traits database")
    })
  )

  it.effect("exits with 1 when parsing fails before dispatch", () =>
    Effect.gen(function* () {
      const { result } = yield* start({ args: ["unknown-command"], canPrompt: false })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 1))
    })
  )

  it.effect("prunes saved decisions without credentials", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({
        args: ["prune", "--dry-run"],
        canPrompt: false,
        files: { "traits.json": configured["traits.json"], ".gitignore": configured[".gitignore"] }
      })
      assert.isTrue(Exit.isSuccess(result))
      assert.include(
        lines,
        "Would delete 0 of 0 saved decisions and passes.\n  0 file no longer checked\n  0 decision model no longer configured\n  0 segment no checked file holds now, or criteria no trait holds now\nWould delete 0 of 0 saved comparisons of traits."
      )
    })
  )

  it.effect("warns before nested commands produce output", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["telemetry", "status"], canPrompt: true })
      assert.strictEqual(result._tag, "Success")
      assert.include(lines[1]!, "Telemetry is off")
    })
  )
})
