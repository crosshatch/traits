import { stripVTControlCharacters } from "node:util"

import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import {
  Array,
  type Cause,
  Console,
  Effect,
  Exit,
  FileSystem,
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

import { AllowanceChangedError, AllowanceStore } from "../Allowance/index.ts"
import * as AllowanceSetup from "../Cli/AllowanceSetup.ts"
import * as Cli from "../Cli/Cli.ts"
import { TokenCount, Money } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { TraitsEnv } from "../TraitsEnv.ts"
import * as Registry from "./Registry.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"

const unlimitedWarning = "Warning: Weekly allowance is unlimited. Set a limit with `traits allowance set --usd 5`."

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
  return { lines, result, root }
}, Effect.provide(NodeServices.layer))

const configured = {
  "traits.json": '{"models":{"decision":"openai/gpt"}}',
  ".env": "OPENAI_API_KEY=test",
  ".gitignore": "/traits.sqlite\n/traits.sqlite-*\n"
}

describe("command startup", () => {
  it.effect("reports missing configuration before any allowance prompt", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["evaluate"], canPrompt: true })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(lines, "\n"), "traits.json")
      assert.notInclude(Array.join(lines, "\n"), "Weekly decision model allowance")
    })
  )

  it.effect("does not initialize SQLite for listing or invalid flags", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      for (const args of [
        ["list", "traits"],
        ["evaluate", "--loop=2"]
      ]) {
        const { root, result } = yield* start({ args, canPrompt: false, files: configured })
        assert.strictEqual(Exit.isSuccess(result), args[0] === "list")
        const created = yield* fs.exists(path.join(root, "traits.sqlite"))
        assert.isFalse(created)
      }
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("checks traits and requested agent permissions before funding evaluation", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({
        args: ["evaluate", "--fix-violations"],
        canPrompt: true,
        files: {
          ...configured,
          "traits/broken.md": "missing frontmatter"
        }
      })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
      const output = Array.join(lines, "\n")
      assert.include(output, "traits/broken.md")
      assert.include(output, "edit access")
      assert.notInclude(output, "Weekly decision model allowance")
    })
  )

  it.effect("keeps list and telemetry usable with broken storage and no credentials", () =>
    Effect.gen(function* () {
      const files = { "traits.sqlite": "broken", "traits.json": configured["traits.json"], "a.ts": "" }
      const listed = yield* start({ args: ["list", "files"], canPrompt: false, files })
      assert.isTrue(Exit.isSuccess(listed.result))
      assert.include(Array.join(listed.lines, "\n"), "a.ts")
      const telemetry = yield* start({ args: ["telemetry", "status"], canPrompt: false, files })
      assert.isTrue(Exit.isSuccess(telemetry.result))
      const allowance = yield* start({ args: ["allowance", "status"], canPrompt: false, files })
      Runtime.defaultTeardown(allowance.result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(allowance.lines, "\n"), "Cannot access the Traits database")
    })
  )

  it.effect("exits with 1 when parsing fails before dispatch", () =>
    Effect.gen(function* () {
      const { result } = yield* start({ args: ["unknown-command"], canPrompt: false })
      assert.isTrue(Exit.isFailure(result))
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 1))
    })
  )

  it.effect("warns before the allowance prompt and exits without help on cancellation", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["evaluate"], canPrompt: true, files: configured })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 130))
      assert.isTrue(Exit.hasInterrupts(result))
      assert.include(lines[1]!, "Weekly decision model allowance (USD)")
      assert.strictEqual(String.trim(Array.join(Array.drop(lines, 2), "")), "")
    })
  )

  it.effect("confirms the weekly allowance with a formatted USD amount", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["allowance", "set", "--usd=2.50"], canPrompt: false })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 0))
      assert.isTrue(Exit.isSuccess(result))
      assert.deepEqual(Array.drop(lines, 1), ["Weekly allowance set to $2.50."])
    })
  )

  it.effect("does nothing when there are no missing prices to clear", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["allowance", "clear-unpriced"], canPrompt: false })
      assert.isTrue(Exit.isSuccess(result))
      assert.include(lines, "No missing prices to acknowledge.")
    })
  )

  it.effect("prunes saved assessments without credentials or an allowance", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({
        args: ["prune", "--dry-run"],
        canPrompt: false,
        files: { "traits.json": configured["traits.json"], ".gitignore": configured[".gitignore"] }
      })
      assert.isTrue(Exit.isSuccess(result))
      assert.include(
        lines,
        "Would delete 0 of 0 saved assessments.\n  0 file no longer checked\n  0 trait no longer present\n  0 decision model no longer configured\n  0 earlier version of a file or trait"
      )
    })
  )

  it.effect("keeps the journal off until enabled and deletes it only once confirmed", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const files = { "traits.journal": "", ".gitignore": configured[".gitignore"] }
      const status = yield* start({ args: ["journal", "status"], canPrompt: false })
      assert.isTrue(Exit.isSuccess(status.result))
      assert.include(status.lines, "The journal is off. Turn it on with `traits journal enable`.")
      const enabled = yield* start({ args: ["journal", "enable"], canPrompt: false })
      assert.isTrue(Exit.isSuccess(enabled.result))
      assert.include(enabled.lines, "The journal is on. Commit traits.journal with the trait files it records.")
      const absent = yield* start({ args: ["journal", "disable"], canPrompt: false })
      assert.isTrue(Exit.isSuccess(absent.result))
      assert.include(absent.lines, "The journal is already off.")
      const unconfirmed = yield* start({ args: ["journal", "disable"], canPrompt: false, files })
      Runtime.defaultTeardown(unconfirmed.result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(unconfirmed.lines, "\n"), "--yes")
      const kept = yield* fs.exists(path.join(unconfirmed.root, "traits.journal"))
      assert.isTrue(kept)
      const confirmed = yield* start({ args: ["journal", "disable", "--yes"], canPrompt: false, files })
      assert.isTrue(Exit.isSuccess(confirmed.result))
      assert.include(confirmed.lines, "The journal is off. Deleted traits.journal.")
      const remains = yield* fs.exists(path.join(confirmed.root, "traits.journal"))
      assert.isFalse(remains)
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("allows explicit missing-price policy changes with or without a weekly limit", () =>
    Effect.gen(function* () {
      const policy = yield* start({ args: ["allowance", "set", "--unpriced", "warn"], canPrompt: false })
      assert.isTrue(Exit.isSuccess(policy.result))
      assert.include(Array.join(policy.lines, " "), "Actual spending may exceed")
      const combined = yield* start({
        args: ["allowance", "set", "--usd", "0.50", "--unpriced", "block"],
        canPrompt: false
      })
      assert.isTrue(Exit.isSuccess(combined.result))
      assert.include(Array.join(combined.lines, " "), "$0.50")
      const invalid = yield* start({ args: ["allowance", "set", "--unpriced", "ignore"], canPrompt: false })
      assert.isTrue(Exit.isFailure(invalid.result))
      const empty = yield* start({ args: ["allowance", "set"], canPrompt: false })
      assert.isTrue(Exit.isFailure(empty.result))
    })
  )

  it.effect("accepts an unlimited weekly allowance", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["allowance", "set", "--usd", "-1"], canPrompt: false })
      assert.isTrue(Exit.isSuccess(result))
      assert.deepEqual(Array.drop(lines, 1), [unlimitedWarning])
    })
  )

  it.effect("warns on stderr for each unlimited run until a finite limit replaces it", () =>
    Effect.gen(function* () {
      const warnings: Array<string> = []
      const ensure = (limit?: Money.UsdLimit) =>
        AllowanceSetup.ensure(limit).pipe(
          Effect.provideService(Console.Console, {
            ...console,
            error: (text: string) => warnings.push(String.trim(stripVTControlCharacters(text)))
          })
        )
      yield* ensure(Money.Unlimited)
      assert.deepEqual(warnings, [unlimitedWarning])
      yield* ensure()
      yield* ensure(Money.Usd.make(5))
      assert.deepEqual(warnings, [unlimitedWarning, unlimitedWarning])
    }).pipe(Effect.provide([TempAllowance.layer(), NodeServices.layer]))
  )

  it("reads USD amounts and -1 without treating overflow as unlimited", () => {
    for (const invalid of [-2, -0.5, 0.0000000001, Infinity, -Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      assert.isFalse(S.is(Money.UsdLimit)(invalid))
    }
    const decode = S.decodeOption(Money.UsdLimitFromString)
    const encode = S.encodeOption(Money.UsdLimitFromString)
    for (const [text, expected] of [
      [" -1 ", Money.Unlimited],
      ["0", Money.Usd.make(0)],
      ["2.50", Money.Usd.make(2.5)],
      [".5", Money.Usd.make(0.5)],
      ["0.000001", Money.Usd.make(0.000001)]
    ] as const) {
      assert.deepEqual(decode(text), Option.some(expected))
      assert.deepEqual(encode(expected), Option.some(`${expected}`))
    }
    assert.deepEqual(decode("0.000000001"), Option.some(Money.Usd.make(1e-9)))
    assert.deepEqual(encode(Money.Usd.make(1e-9)), Option.some("0.000000001"))
    for (const text of [
      String.repeat("9", 400),
      "infinity",
      "-infinity",
      "",
      "-2",
      "-1k",
      "-1.0",
      "1.2.5",
      "5 m",
      "2m",
      "1k",
      "0.0000000001",
      "$5",
      "0.0001k",
      "9007199254740992"
    ]) {
      assert.deepEqual(decode(text), Option.none())
    }
  })

  it.effect("reports a conflicting CLI write without overwriting the newer allowance", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const stale = yield* allowance.status
      yield* allowance.set(stale.limit, Money.Usd.make(50))
      const error = yield* AllowanceSetup.ensure(Money.Usd.make(200)).pipe(
        Effect.updateService(AllowanceStore.AllowanceStore, (store) => ({ ...store, status: Effect.succeed(stale) })),
        Effect.flip
      )
      assert.instanceOf(error, AllowanceChangedError)
      assert.strictEqual(Runtime.getErrorExitCode(error), 3)
      assert.include(CliError.getUserMessage(error), "traits allowance status")
      const current = yield* allowance.status
      assert.strictEqual(current.limit, 50)
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(100)), NodeServices.layer]))
  )

  it.effect("retries only when a raised limit exceeds the recorded spend", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.record({
        requests: 1,
        tokens: { input: TokenCount.make(150), output: TokenCount.make(0) },
        cost: Money.Usd.make(150),
        unpricedRequests: 0
      })
      const input = yield* Queue.unbounded<Terminal.UserInput, Cause.Done>()
      for (const name of ["120", "enter", "-", "1", "enter"]) {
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
      const unlimited = yield* allowance.status
      assert.strictEqual(unlimited.limit, -1)
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(100)), NodeServices.layer]))
  )

  it.effect("still requires an allowance when prompting is disabled", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["evaluate"], canPrompt: false, files: configured })
      assert.strictEqual(result._tag, "Failure")
      assert.isFalse(Exit.hasInterrupts(result))
      assert.include(Array.join(lines, "\n"), "No decision model allowance is set for this checkout.")
    })
  )

  it.effect("exits with 3 when evaluation flags are invalid", () =>
    Effect.gen(function* () {
      const { result } = yield* start({ args: ["evaluate", "--loop=2"], canPrompt: false })
      assert.isTrue(Exit.isFailure(result))
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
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
