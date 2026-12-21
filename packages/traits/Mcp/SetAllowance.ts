import { Effect, FileSystem, Match, Path, Predicate, Schema as S } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"

import { AllowanceError } from "../Allowance/index.ts"
import { AllowanceChangedError } from "../AllowanceStore/index.ts"
import { DatabaseError } from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { FileAccessError } from "../schema/FileAccessError.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as AllowancePrompts from "./AllowancePrompts.ts"

export const SetAllowance = Tool.make("setAllowance", {
  description:
    "Call without arguments only when the user explicitly asks to resume Traits. If missing prices block spending, this prompts for a choice automatically. When explicitly asked to clear current missing prices once or configure future handling, use configureUnpriced: true to ask for the choice without changing the limit or pause state. For an InputRequired prompt from evaluate or setAllowance, follow its instructions and submit the explicit response using answer with the same requestId. Amounts are in USD. Never infer an amount or retry a decline, cancellation or stale request. When available, refresh the tools and run evaluate.",
  parameters: S.Struct({
    configureUnpriced: S.Literal(true).pipe(S.optionalKey),
    answer: AllowancePrompts.Answer.pipe(S.optionalKey)
  }),
  success: S.Struct({ status: AllowancePrompts.AllowanceOutcome }),
  failure: S.Union([AllowanceError, AllowanceChangedError, DatabaseError, FileAccessError]),
  dependencies: [McpSchema.McpServerClient, GitRoot, FileSystem.FileSystem, Path.Path]
})
  .annotate(Tool.Title, "Set Allowance")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(SetAllowance)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const prompts = yield* AllowancePrompts.AllowancePrompts
    return {
      setAllowance: Effect.fn("Mcp.setAllowance")(function* ({ answer, configureUnpriced }) {
        const status = yield* Match.value(answer).pipe(
          Match.when(Predicate.isUndefined, () =>
            (configureUnpriced === true ? prompts.configureUnpriced : prompts.resume).pipe(
              Effect.provide(TraitsConfig.layer)
            )
          ),
          Match.orElse((value) => prompts.submit(value))
        )
        return { status }
      })
    }
  })
)
