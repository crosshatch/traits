import { Effect, Schema as S } from "effect"
import { McpSchema, Tool, Toolkit } from "effect/ai"

import * as AllowancePrompts from "./AllowancePrompts.ts"

export const SetAllowance = Tool.make("setAllowance", {
  description:
    "Only call when the user explicitly asks to resume Traits or reopen the allowance prompt. Never call automatically after a decline or incomplete check. The user chooses the amount in a form if needed. If available, run evaluate. If declined or exhausted, do not retry. Inherited sessions must leave funding to the parent.",
  success: S.Struct({ status: AllowancePrompts.AllowanceOutcome }),
  failure: S.ErrorInstance(),
  dependencies: [McpSchema.McpServerClient]
})
  .annotate(Tool.Title, "Set Allowance")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(SetAllowance)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const prompts = yield* AllowancePrompts.AllowancePrompts
    return {
      setAllowance: Effect.fn("Mcp.setAllowance")(function* () {
        return { status: yield* prompts.request }
      })
    }
  })
)
