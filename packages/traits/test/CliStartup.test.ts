import { stripVTControlCharacters } from "node:util"

import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import {
  Array,
  type Cause,
  Console,
  Effect,
  Exit,
  Option,
  Path,
  Queue,
  Runtime,
  Schema as S,
  Stdio,
  String,
  Terminal,
  Tracer
} from "effect"
import { CliError, TerminalCapabilities } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"

import { AllowanceLimit, AllowanceLimitFromString } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as AllowanceSetup from "../Cli/AllowanceSetup.ts"
import * as Cli from "../Cli/Cli.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { TraitsEnv } from "../TraitsEnv.ts"
import * as Registry from "./Registry.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"

const terminal = (input: Queue.Queue<Terminal.UserInput, Cause.Done>, record: (text: string) => void) =>
  Terminal.make({
    columns: Effect.succeed(100),
    rows: Effect.succeed(24),
    size: Effect.die("unused"),
    readLine: Effect.die("unused"),
    readInput: Effect.succeed(input),
    display: (text) => Effect.sync(() => record(text))
  })

const start = Effect.fnUntraced(function* (args: ReadonlyArray<string>, canPrompt: boolean) {
  const path = yield* Path.Path
  const root = yield* TempRepo.make({})
  const lines: Array<string> = []
  const record = (text: string) => {
    lines.push(String.trim(stripVTControlCharacters(text)))
  }
  let lookups = 0
  // Close input so evaluate stops at its first prompt.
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
  return { lines, result }
}, Effect.provide(NodeServices.layer))

describe("command startup", () => {
  it.effect("exits with 1 when parsing fails before dispatch", () =>
    Effect.gen(function* () {
      const { result } = yield* start(["unknown-command"], false)
      assert.isTrue(Exit.isFailure(result))
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 1))
    })
  )

  it.effect("warns before the allowance prompt and exits without help on cancellation", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start(["evaluate"], true)
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 130))
      assert.isTrue(Exit.hasInterrupts(result))
      assert.include(lines[1]!, "Weekly decision model allowance (tokens)")
      assert.strictEqual(String.trim(Array.join(Array.drop(lines, 2), "")), "")
    })
  )

  it.effect("confirms the weekly allowance with a formatted token count", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start(["allowance", "set", "--tokens=100m"], false)
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 0))
      assert.isTrue(Exit.isSuccess(result))
      assert.deepEqual(Array.drop(lines, 1), ["Weekly allowance set to 100,000,000 tokens."])
    })
  )

  it("reads token counts with and without a suffix and rejects anything else", () => {
    const decode = S.decodeOption(AllowanceLimitFromString)
    const encode = S.encodeOption(AllowanceLimitFromString)
    for (const [text, expected] of [
      ["500000", 500_000],
      ["500k", 500_000],
      ["2.5M", 2_500_000],
      [".5m", 500_000],
      [" 1b ", 1_000_000_000]
    ] as const) {
      const tokens = AllowanceLimit.make(expected)
      assert.deepEqual(decode(text), Option.some(tokens))
      assert.deepEqual(encode(tokens), Option.some(`${expected}`))
    }
    for (const text of ["", "0", "-1", "1.2.5", "5 m", "$5", "0.0001k", "9007199254740992"]) {
      assert.deepEqual(decode(text), Option.none())
    }
  })

  it.effect("reports a conflicting CLI write without overwriting the newer allowance", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const stale = yield* allowance.status
      yield* allowance.set(stale.limit, AllowanceLimit.make(50))
      const error = yield* AllowanceSetup.ensure(AllowanceLimit.make(200)).pipe(
        Effect.updateService(AllowanceStore.AllowanceStore, (store) => ({ ...store, status: Effect.succeed(stale) })),
        Effect.flip
      )
      assert.instanceOf(error, AllowanceStore.AllowanceChangedError)
      assert.strictEqual(Runtime.getErrorExitCode(error), 3)
      assert.include(CliError.getUserMessage(error), "traits allowance status")
      const current = yield* allowance.status
      assert.strictEqual(current.limit, 50)
    }).pipe(Effect.provide([TempAllowance.layer(100), NodeServices.layer]))
  )

  it.effect("retries only when a raised limit exceeds the recorded spend", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.record({ requests: 1, inputTokens: 150, outputTokens: 0, cost: 0, unpricedRequests: 1 })
      const input = yield* Queue.unbounded<Terminal.UserInput, Cause.Done>()
      for (const name of ["120", "enter", "200", "enter"]) {
        yield* Queue.offer(input, {
          input: Option.some(name),
          key: { name, ctrl: false, meta: false, shift: false }
        })
      }
      yield* Queue.end(input)
      const raise = AllowanceSetup.raise.pipe(
        Effect.provideService(
          Terminal.Terminal,
          terminal(input, () => {})
        ),
        Effect.provideService(TerminalCapabilities.TerminalCapabilities, {
          canPrompt: true,
          canAnimate: false,
          canColor: false
        })
      )
      const insufficient = yield* raise
      assert.isFalse(insufficient)
      const saved = yield* allowance.status
      assert.strictEqual(saved.limit, 120)
      const funded = yield* raise
      assert.isTrue(funded)
    }).pipe(Effect.provide([TempAllowance.layer(100), NodeServices.layer]))
  )

  it.effect("still requires an allowance when prompting is disabled", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start(["evaluate"], false)
      assert.strictEqual(result._tag, "Failure")
      assert.isFalse(Exit.hasInterrupts(result))
      assert.include(Array.join(lines, "\n"), "No decision model allowance is set for this checkout.")
    })
  )

  it.effect("exits with 3 when evaluation flags are invalid", () =>
    Effect.gen(function* () {
      const { result } = yield* start(["evaluate", "--loop=2"], false)
      assert.isTrue(Exit.isFailure(result))
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
    })
  )

  it.effect("warns before nested commands produce output", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start(["telemetry", "status"], true)
      assert.strictEqual(result._tag, "Success")
      assert.include(lines[1]!, "Telemetry is off")
    })
  )
})
