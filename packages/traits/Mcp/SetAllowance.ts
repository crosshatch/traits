import { Effect, FileSystem, Match, Path, Predicate, Schema as S } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"

import { AllowanceChangedError, AllowanceError } from "../Allowance/index.ts"
import { Database, DatabaseError } from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { FileAccessError } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as AllowancePrompts from "./AllowancePrompts.ts"

export const SetAllowance = Tool.make("setAllowance", {
  description:
    "Call without arguments only when the user explicitly asks to resume Traits. For an InputRequired prompt from check or setAllowance, follow its instructions and submit the explicit response using answer with the same requestId. Amounts are in USD. Never infer an amount or retry a decline, cancellation or stale request. When available, refresh the tools and run check.",
  parameters: S.Struct({
    answer: AllowancePrompts.AllowanceAnswer.annotateKey({
      description: "The user's explicit response to an InputRequired prompt, with that prompt's requestId."
    }).pipe(S.optionalKey)
  }),
  success: S.Struct({ status: AllowancePrompts.AllowanceOutcome }),
  failure: S.Union([AllowanceError, AllowanceChangedError, DatabaseError, FileAccessError]),
  dependencies: [
    McpSchema.McpServerClient,
    GitRoot,
    FileSystem.FileSystem,
    Path.Path,
    Database,
    TraitsSession.TraitsSession
  ]
})
  .annotate(Tool.Title, "Set Allowance")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(SetAllowance)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const session = yield* ContextUtil.pick(AllowancePrompts.PromptSession)
    return {
      setAllowance: Effect.fn("Mcp.setAllowance")(
        (params) =>
          Match.value(params.answer).pipe(
            Match.when(Predicate.isUndefined, () => AllowancePrompts.resume),
            Match.orElse(AllowancePrompts.submit),
            Effect.map((status) => ({ status })),
            Effect.provide(TraitsConfig.layer)
          ),
        Effect.provide(session)
      )
    }
  })
)
