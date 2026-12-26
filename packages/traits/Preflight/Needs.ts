import { Context, Schema as S } from "effect"

import { AgentPermission } from "../TraitsConfig/index.ts"

/** Something the agent is about to be used for, as the subject of a sentence, and the access it takes. */
export type Need = typeof Need.Type
export const Need = S.Struct({ label: S.String, permission: AgentPermission })

/** What the current command is about to use the agent for, which the check holds the configured agent to. */
export class Needs extends Context.Reference<ReadonlyArray<Need>>("traits/Preflight/Needs", {
  defaultValue: () => []
}) {}
