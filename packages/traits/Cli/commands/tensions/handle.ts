import { Array, Effect, Layer, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { EnvFile, ProjectStore } from "../../../Local/index.ts"
import * as Preflight from "../../../Preflight/index.ts"
import * as Tension from "../../../Tension/index.ts"
import * as Trait from "../../../Trait/index.ts"
import * as Format from "../../../util/Format.ts"
import * as AllowanceSetup from "../../AllowanceSetup.ts"
import * as Display from "../../Display.ts"
import { Verbose } from "../../Flags.ts"
import * as Progress from "../../Progress.ts"
import { printSpend } from "../check/printSpend.ts"
import type { Args } from "./tensions.ts"

/** The tensions have already been printed. This carries the exit code for a run that found some. */
export class TensionsFoundError extends S.TaggedError<TensionsFoundError, { readonly brand: unique symbol }>()(
  "TensionsFoundError",
  {}
) {
  override readonly [CliError.userMessage] = "Tensions were found."
  override readonly [Runtime.errorExitCode] = 1
}

export class IncompleteComparisonError extends S.TaggedError<
  IncompleteComparisonError,
  { readonly brand: unique symbol }
>()("IncompleteComparisonError", {
  unanswered: S.Int.check(S.isGreaterThan(0))
}) {
  override readonly [Runtime.errorExitCode] = 2
  override get [CliError.userMessage]() {
    return `${Format.pluralize(this.unanswered, "pair")} of traits could not be compared.`
  }
}

const print = Effect.fnUntraced(function* ({
  tensions,
  counts: { compared, asked },
  uncertain,
  dismissed
}: Tension.TensionDetection) {
  const display = yield* Display.stdout
  const groups = Tension.groups(tensions)
  const blocks = Array.map(groups, ({ tensions }, index) =>
    Array.join(
      [
        Display.style({ display, color: "bold", text: `Group ${index + 1}` }),
        ...Array.map(
          tensions,
          ({ first, second, relation, probability }) =>
            `  ${relation} (${probability.toFixed(2)})\n    ${first}\n    ${second}`
        )
      ],
      "\n"
    )
  )
  if (Array.isArrayNonEmpty(blocks)) {
    yield* Display.log(Array.join(blocks, "\n\n"), true)
  }
  for (const { first, second, relation, probability } of uncertain) {
    yield* Display.log(`Uncertain ${relation} (${probability.toFixed(2)})  ${first} / ${second}`)
  }
  if (yield* Verbose) {
    for (const {
      tension: { first, second },
      reason
    } of dismissed) {
      yield* Display.log(`Dismissed ${first} / ${second} — ${reason}`)
    }
  }
  const summary = `${Format.pluralize(tensions.length, "tension")} in ${Format.pluralize(compared, "pair")} of traits, ${Format.count(asked)} newly compared. ${uncertain.length} uncertain, ${dismissed.length} dismissed.`
  yield* Display.log(
    Array.isReadonlyArrayEmpty(tensions) ? Display.style({ display, color: "green", text: summary }) : summary
  )
})

const run = Effect.fnUntraced(
  function* (args: Args) {
    let detection = yield* Tension.detect({ traits: yield* Trait.traits })
    if (args.resolve && Array.isReadonlyArrayNonEmpty(detection.tensions)) {
      yield* print(detection)
      yield* Display.diagnostic(
        `Resolving ${Format.pluralize(Tension.groups(detection.tensions).length, "group")} of tensions…`,
        true
      )
      const resolution = yield* Tension.resolve(detection.tensions).pipe(Progress.withAgentProgress)
      yield* Display.endSection
      for (const { action, reason } of resolution) {
        const label = Tension.Resolution.ResolutionAction.match(action, {
          Replace: ({ before }) => `Changed ${Array.join(before, ", ")}`,
          Review: ({ decision, first, second }) =>
            `${decision === "dismiss" ? "Dismissed" : "Deferred"} ${first} / ${second}`
        })
        yield* Display.log(`${label} — ${reason}`)
      }
      if (Array.some(resolution, ({ action }) => action._tag === "Replace" || action.decision === "dismiss")) {
        detection = yield* Tension.detect({ traits: yield* Trait.traits })
        yield* print(detection)
      } else {
        yield* Display.diagnostic("No traits changed or tensions dismissed.", true)
      }
    } else {
      yield* print(detection)
    }
    const { unanswered } = detection.counts
    if (unanswered > 0) {
      return yield* IncompleteComparisonError.make({ unanswered })
    }
    if (Array.isReadonlyArrayNonEmpty(detection.tensions)) {
      return yield* TensionsFoundError.make({})
    }
  },
  Effect.onExit(() => printSpend)
)

export default Effect.fn("Cli.Tensions")((args: Args) =>
  Display.setupWarnings.pipe(
    Effect.andThen(AllowanceSetup.ensure(args.allowance, args.unpriced)),
    Effect.andThen(run(args)),
    Effect.provide(
      ProjectStore.layer.pipe(Layer.provideMerge(Preflight.layerAgent), Layer.provideMerge(EnvFile.layer(args.dotenv)))
    ),
    Effect.provideService(
      Preflight.Needs,
      args.resolve ? [{ label: "Resolving tensions", permission: "read" } as const] : []
    )
  )
)
