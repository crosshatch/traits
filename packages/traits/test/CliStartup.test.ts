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
  Layer,
  Option,
  Path,
  Queue,
  Runtime,
  Schema as S,
  Stdio,
  String,
  Terminal,
  Tracer,
  pipe
} from "effect"
import { CliError, TerminalCapabilities } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"

import { AllowanceChangedError, AllowanceStore } from "../Allowance/index.ts"
import * as AllowanceSetup from "../Cli/AllowanceSetup.ts"
import * as Cli from "../Cli/Cli.ts"
import { DatabaseProvider } from "../Database/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import { TokenCount, Money } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { TraitsEnv } from "../TraitsEnv.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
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
      const { lines, result } = yield* start({ args: ["check"], canPrompt: true })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(lines, "\n"), "traits.json")
      assert.notInclude(Array.join(lines, "\n"), "Weekly decision model allowance")
    })
  )

  it.effect("checks traits and requested agent permissions before funding a check", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({
        args: ["check", "--fix-violations"],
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

  const shared = "node_modules/dep/traits/shared.md"
  const pendingConfig = `{"models":{"decision":"openai/gpt"},"inheritance":{"node_modules/dep/traits":{"shared":"y:${String.repeat("0", 64)}"}}}`
  const pendingFiles = {
    ...configured,
    "traits.json": pendingConfig,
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
      assert.notInclude(output, "Weekly decision model allowance")
      const kept = yield* fs.readFileString(path.join(frozen.root, "traits.json"))
      assert.strictEqual(kept, pendingConfig)

      const status = yield* start({ args: ["inheritance", "status"], canPrompt: false, files: pendingFiles })
      assert.isTrue(Exit.isSuccess(status.result))
      assert.include(
        status.lines,
        "0 enabled, 0 disabled, 1 pending, 0 unreadable, 0 removed. Review pending traits with `traits inheritance review`."
      )
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("reviews pending traits only with --unattended when it cannot prompt, and saves the ruling", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const unasked = yield* start({
        args: ["inheritance", "review", "--allowance", "2", "--unpriced", "warn"],
        canPrompt: false,
        files: pendingFiles
      })
      Runtime.defaultTeardown(unasked.result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(unasked.lines, "\n"), "--unattended")

      const reviewed = yield* start({
        args: ["inheritance", "review", "--unattended", "--allowance", "2", "--unpriced", "warn"],
        canPrompt: false,
        files: pendingFiles
      })
      assert.isTrue(Exit.isSuccess(reviewed.result))
      const review = Array.join(reviewed.lines, "\n")
      assert.include(review, `Enabled ${shared}.`)
      assert.include(review, "Reviewed 1 of 1 trait. Commit traits.json.")
      const saved = yield* fs.readFileString(path.join(reviewed.root, "traits.json"))
      assert.notInclude(saved, String.repeat("0", 64))
      assert.include(saved, '"node_modules/dep/traits": {\n      "shared": "y:')
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("disables and enables a trait from outside the project, and refuses one of the project's own", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const disabled = yield* start({ args: ["inheritance", "disable", shared], canPrompt: false, files: pendingFiles })
      assert.isTrue(Exit.isSuccess(disabled.result))
      assert.include(disabled.lines, `Disabled ${shared}, so it is not checked against. Commit traits.json.`)
      const turned = yield* fs.readFileString(path.join(disabled.root, "traits.json"))
      assert.match(turned, /"node_modules\/dep\/traits": \{\n {6}"shared": "n:/u)
      const enabled = yield* start({ args: ["inheritance", "enable", shared], canPrompt: false, files: pendingFiles })
      assert.isTrue(Exit.isSuccess(enabled.result))
      assert.include(Array.join(enabled.lines, "\n"), `Enabled ${shared}.`)
      const own = yield* start({
        args: ["inheritance", "enable", "traits/example.md"],
        canPrompt: false,
        files: pendingFiles
      })
      Runtime.defaultTeardown(own.result, (code) => assert.notStrictEqual(code, 0))
    }).pipe(Effect.provide(NodeServices.layer))
  )

  it.effect("reports broken storage", () =>
    Effect.gen(function* () {
      const allowance = yield* start({
        args: ["allowance", "status"],
        canPrompt: false,
        files: { "traits.sqlite": "broken", "traits.json": configured["traits.json"], "a.ts": "" }
      })
      Runtime.defaultTeardown(allowance.result, (code) => assert.strictEqual(code, 3))
      assert.include(Array.join(allowance.lines, "\n"), "Cannot access the Traits database")
    })
  )

  it.effect("exits with 1 when parsing fails before dispatch", () =>
    Effect.gen(function* () {
      const { result } = yield* start({ args: ["unknown-command"], canPrompt: false })
      Runtime.defaultTeardown(result, (code) => assert.strictEqual(code, 1))
    })
  )

  it.effect("warns before the allowance prompt and exits without help on cancellation", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["check"], canPrompt: true, files: configured })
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
        "Would delete 0 of 0 saved assessments.\n  0 file no longer checked\n  0 decision model no longer configured\n  0 earlier version of a file, or criteria no trait holds now\nWould delete 0 of 0 saved comparisons of traits."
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
      assert.include(
        status.lines,
        "Warning: `traits journal` is experimental. It may change or be removed in any release."
      )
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
            error: (text: string) => warnings.push(pipe(text, stripVTControlCharacters, String.trim))
          })
        )
      yield* ensure(Money.Unlimited)
      assert.deepEqual(warnings, [unlimitedWarning])
      yield* ensure()
      yield* ensure(Money.Usd.make(5))
      assert.deepEqual(warnings, [unlimitedWarning, unlimitedWarning])
    }).pipe(Effect.provide(TempAllowance.layer().pipe(Layer.provideMerge(NodeServices.layer))))
  )

  it("reads USD amounts and -1 without treating overflow as unlimited", () => {
    for (const invalid of [-2, -0.5, 0.0000000001, Infinity, -Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      assert.isFalse(pipe(invalid, S.is(Money.UsdLimit)))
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
      const stale = yield* AllowanceStore.status
      yield* AllowanceStore.set(stale.limit, Money.Usd.make(50))
      const error = yield* AllowanceStore.set(stale.limit, Money.Usd.make(200)).pipe(Effect.flip)
      assert.instanceOf(error, AllowanceChangedError)
      assert.strictEqual(Runtime.getErrorExitCode(error), 3)
      assert.include(CliError.getUserMessage(error), "traits allowance status")
      const current = yield* AllowanceStore.status
      assert.strictEqual(current.limit, 50)
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(100)).pipe(Layer.provideMerge(NodeServices.layer))))
  )

  it.effect("retries only when a raised limit exceeds the recorded spend", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.record({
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
      const saved = yield* AllowanceStore.status
      assert.strictEqual(saved.limit, 120)
      const funded = yield* raise
      assert.isTrue(funded)
      const unlimited = yield* AllowanceStore.status
      assert.strictEqual(unlimited.limit, -1)
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(100)).pipe(Layer.provideMerge(NodeServices.layer))))
  )

  it.effect("still requires an allowance when prompting is disabled", () =>
    Effect.gen(function* () {
      const { lines, result } = yield* start({ args: ["check"], canPrompt: false, files: configured })
      assert.strictEqual(result._tag, "Failure")
      assert.isFalse(Exit.hasInterrupts(result))
      assert.include(Array.join(lines, "\n"), "No decision model allowance is set for this checkout.")
    })
  )

  it.effect("exits with 3 when check flags are invalid", () =>
    Effect.gen(function* () {
      const { result } = yield* start({ args: ["check", "--loop=2"], canPrompt: false })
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
