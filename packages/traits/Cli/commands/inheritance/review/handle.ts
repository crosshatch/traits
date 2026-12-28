import { Array, Console, Effect, Layer, Runtime, Schema as S } from "effect"
import { CliError, Prompt } from "effect/cli"

import * as Check from "../../../../Check/index.ts"
import * as Inheritance from "../../../../Inheritance/index.ts"
import { EnvFile, ProjectStore } from "../../../../Local/index.ts"
import * as Preflight from "../../../../Preflight/index.ts"
import * as Report from "../../../../Report/index.ts"
import { WorkspacePath } from "../../../../schema/index.ts"
import * as TraitsConfig from "../../../../TraitsConfig/index.ts"
import * as Format from "../../../../util/Format.ts"
import * as AllowanceSetup from "../../../AllowanceSetup.ts"
import * as CliUtil from "../../../CliUtil.ts"
import * as Display from "../../../Display.ts"
import * as Progress from "../../../Progress.ts"
import * as WorkspaceRelative from "../../../WorkspaceRelative.ts"
import * as After from "../../check/After.ts"
import { printSpend } from "../../check/printSpend.ts"
import type { Args } from "./review.ts"

/** The review had to stop before it was through: a trait needs attention first. What stopped it has already been printed. */
export class ReviewStoppedError extends S.TaggedError<ReviewStoppedError, { readonly brand: unique symbol }>()(
  "ReviewStoppedError",
  {
    remaining: S.Int.annotateKey({ description: "How many traits are left to review." })
  }
) {
  override readonly [Runtime.errorExitCode] = 1
  override get [CliError.userMessage]() {
    return this.remaining === 0
      ? "Every trait is reviewed. Commit traits.json, and settle what stopped the review."
      : `${Format.pluralize(this.remaining, "trait")} left to review. Run traits inheritance review to continue.`
  }
}

/** The review went through, and suspicions against traits it enabled are still to be settled. */
export class UnsettledSuspicionsError extends S.TaggedError<
  UnsettledSuspicionsError,
  { readonly brand: unique symbol }
>()("UnsettledSuspicionsError", {
  traits: S.NonEmptyArray(WorkspacePath).annotateKey({
    description: "The enabled traits that suspicions remain against."
  })
}) {
  override readonly [Runtime.errorExitCode] = 1
  override get [CliError.userMessage]() {
    return `Suspicions remain against ${Format.pluralize(this.traits.length, "enabled trait")}: ${Array.join(this.traits, ", ")}. Settle them with traits check --fix-violations.`
  }
}

export class ReviewRequiresTerminalError extends S.TaggedError<
  ReviewRequiresTerminalError,
  { readonly brand: unique symbol }
>()("ReviewRequiresTerminalError", {}) {
  override readonly [CliError.userMessage] =
    "Reviewing traits asks for a ruling on each one. Run it in a terminal, or pass --unattended to give each the recommended ruling."
  override readonly [Runtime.errorExitCode] = 3
}

type Choice = "enable" | "disable" | "skip" | "stop"

const choose = (recommended: "enable" | "disable" | undefined) =>
  Prompt.Select<Choice>({
    message: "Check against this trait?",
    choices: Array.map(
      [
        { title: "Enable", value: "enable" },
        { title: "Disable", value: "disable" },
        { title: "Skip for now", value: "skip" },
        { title: "Stop the review", value: "stop" }
      ] as const,
      ({ title, value }) => ({ title: value === recommended ? `${title} (recommended)` : title, value })
    )
  }).pipe(Prompt.run, Effect.catchTags({ QuitError: () => Console.log("").pipe(Effect.andThen(Effect.interrupt)) }))

/** Has the agent fix what the enabled trait flags, and says whether no suspicion against it is left. */
const fix = Effect.fnUntraced(function* (candidate: Inheritance.Candidate) {
  const select = Inheritance.selecting(candidate)
  const before = yield* Check.check.pipe(Progress.checks, select)
  const report = yield* Report.make(before).pipe(Effect.provide(Report.FindingIdGenerator.layer))
  if (report === undefined) {
    return true
  }
  const after = yield* After.run({ mode: "fix", before, report }).pipe(select)
  return after.report === undefined || !Report.hasSuspicions(after.report)
})

const run = Effect.fnUntraced(
  function* (args: Args) {
    const directory = yield* WorkspaceRelative.directory(args.directory)
    const { pending, removed } = yield* Inheritance.reconcile(directory)
    if (Array.isReadonlyArrayNonEmpty(removed)) {
      yield* Display.log(
        `Dropped from traits.json the rulings that no longer apply: ${Array.join(removed, ", ")}. Commit traits.json.`
      )
    }
    if (!Array.isReadonlyArrayNonEmpty(pending)) {
      return yield* Display.log("No traits are pending review.")
    }
    const canPrompt = yield* CliUtil.canPrompt
    if (!args.unattended && !canPrompt) {
      return yield* ReviewRequiresTerminalError.make({})
    }
    const display = yield* Display.stdout
    let { inheritance } = yield* TraitsConfig.CurrentTraitsConfig
    let reviewed = 0
    const unsettled: Array<WorkspacePath> = []
    const stopped = Effect.failSync(() => ReviewStoppedError.make({ remaining: pending.length - reviewed }))
    for (const [index, candidate] of pending.entries()) {
      const analysis = yield* Inheritance.analyze(candidate).pipe(
        Progress.checks,
        TraitsConfig.withInheritance(inheritance)
      )
      yield* Display.log(
        Array.join(
          [
            Display.style({
              display,
              color: "bold",
              text: `Round ${index + 1} of ${pending.length}: ${candidate.trait.name}`
            }),
            Inheritance.describe(analysis)
          ],
          "\n"
        ),
        true
      )
      const recommended = Inheritance.recommend(analysis)
      if (args.unattended && recommended === undefined) {
        yield* Display.diagnostic(
          `${candidate.path} contradicts a trait already checked against, which needs a ruling. Stopping.`,
          true
        )
        return yield* stopped
      }
      const choice: Choice = args.unattended && recommended !== undefined ? recommended : yield* choose(recommended)
      if (choice === "stop") {
        break
      }
      if (choice === "skip") {
        continue
      }
      inheritance = yield* Inheritance.record({
        path: candidate.path,
        digest: candidate.digest,
        enabled: choice === "enable"
      })
      reviewed++
      yield* Display.log(`${choice === "enable" ? "Enabled" : "Disabled"} ${candidate.path}.`, true)
      if (choice === "disable") {
        continue
      }
      const { flagged, incomplete } =
        analysis.preview ??
        (yield* Inheritance.preview(candidate).pipe(Progress.checks, TraitsConfig.withInheritance(inheritance)))
      if (incomplete > 0) {
        yield* Display.diagnostic(
          `${Format.pluralize(incomplete, "check")} against ${candidate.path} could not be finished. Run traits check --trait ${candidate.path}, then continue the review.`,
          true
        )
        return yield* stopped
      }
      if (!Array.isReadonlyArrayNonEmpty(flagged)) {
        continue
      }
      const settled = args.fixViolations ? yield* fix(candidate).pipe(TraitsConfig.withInheritance(inheritance)) : false
      if (!settled) {
        unsettled.push(candidate.path)
      }
    }
    const left = pending.length - reviewed
    yield* Display.log(
      Array.join(
        [
          `Reviewed ${Format.count(reviewed)} of ${Format.pluralize(pending.length, "trait")}.`,
          ...(left > 0
            ? [`${Format.pluralize(left, "trait")} left to review. Run traits inheritance review to continue.`]
            : []),
          ...(reviewed > 0 ? ["Commit traits.json."] : [])
        ],
        " "
      )
    )
    if (Array.isArrayNonEmpty(unsettled)) {
      return yield* UnsettledSuspicionsError.make({ traits: unsettled })
    }
  },
  Effect.onExit(() => printSpend)
)

export default Effect.fn("Cli.Inheritance.Review")(function* (args: Args) {
  return yield* Display.setupWarnings.pipe(
    Effect.andThen(AllowanceSetup.ensure(args.allowance, args.unpriced)),
    Effect.andThen(run(args)),
    Effect.provide(
      ProjectStore.layer.pipe(Layer.provideMerge(Preflight.withAgent), Layer.provideMerge(EnvFile.layer(args.dotenv)))
    ),
    Effect.provideService(
      Preflight.Needs,
      args.fixViolations ? [{ label: "Fixing violations", permission: "edit" } as const] : []
    )
  )
})
