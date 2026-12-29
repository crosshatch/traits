import { Effect, FileSystem, Path, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"

import { AllowanceChangedError, AllowanceError, AllowanceStore } from "../Allowance/index.ts"
import { Database, DatabaseError } from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { FileAccessError, Money } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

export const SetAllowance = Tool.make("setAllowance", {
  description:
    "Set the weekly USD allowance for Traits model requests, shared across this checkout's worktrees. Call it only with an amount the user gave explicitly: when a Traits tool reports that no allowance is set or that it is used up, or when the user asks to turn trait checking on or off or to change its limit. When this is the only Traits tool listed, Traits is off: if the user asks for trait checking, ask them for a weekly amount and call this. 0 turns Traits off and hides its other tools. -1 removes the limit. Never choose an amount for the user.",
  parameters: S.Struct({
    usd: Money.UsdLimit.annotateKey({
      description: "The weekly limit in USD that the user gave. 0 turns Traits off and -1 removes the limit."
    })
  }),
  success: S.Struct({ limit: Money.UsdLimit, instructions: S.String }),
  failure: S.Union([AllowanceError, AllowanceChangedError, DatabaseError, FileAccessError]),
  dependencies: [GitRoot, FileSystem.FileSystem, Path.Path, Database]
})
  .annotate(Tool.Title, "Set Allowance")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(SetAllowance)

export const layer = toolkit.toLayer({
  setAllowance: Effect.fn("Mcp.setAllowance")(function* (params) {
    yield* AllowanceStore.assertCappable(params.usd)
    const { limit } = yield* AllowanceStore.status
    yield* AllowanceStore.set(limit, params.usd)
    return {
      limit: params.usd,
      instructions:
        params.usd === 0
          ? "Traits is off and its other tools are hidden. Tell the user they can ask for trait checking to turn it back on."
          : "Traits is on. Refresh the tools and call check."
    }
  }, Effect.provide(TraitsConfig.layer))
})
