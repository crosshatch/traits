import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"

import { DatabaseError } from "../Database/index.ts"
import * as Settings from "../Settings/index.ts"

export const Disable = Tool.make("disable", {
  description:
    "Turn Traits off for this repository and its worktrees. Its tools are then hidden, this one included, leaving only enable. Call it only when the user asks to turn Traits or trait checking off.",
  success: S.Struct({ next: S.NonEmptyArray(S.String) }),
  failure: DatabaseError,
  dependencies: [SqlClient.SqlClient]
})
  .annotate(Tool.Title, "Disable Traits")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Disable)

export const layer = toolkit.toLayer({
  disable: Effect.fn("Mcp.disable")(function* () {
    yield* Settings.update({ disabled: true })
    return {
      next: Array.make(
        "Traits is off and its other tools are hidden. Tell the user they can ask for trait checking to turn it back on."
      )
    }
  })
})
