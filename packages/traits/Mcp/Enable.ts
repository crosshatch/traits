import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"

import { DatabaseError } from "../Database/index.ts"
import * as Settings from "../Settings/index.ts"

export const Enable = Tool.make("enable", {
  description:
    "Turn Traits back on for this repository and its worktrees. When this is the only Traits tool listed, Traits is off. Call it only when the user asks for trait checking or to turn Traits on. It then hides itself and the other tools return.",
  success: S.Struct({ next: S.NonEmptyArray(S.String) }),
  failure: DatabaseError,
  dependencies: [SqlClient.SqlClient]
})
  .annotate(Tool.Title, "Enable Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Enable)

export const layer = toolkit.toLayer({
  enable: Effect.fn("Mcp.enable")(function* () {
    yield* Settings.update({ disabled: false })
    return { next: Array.make("Traits is on. Refresh the tools and call check.") }
  })
})
