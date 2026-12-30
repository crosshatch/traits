import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"

import { GitRoot } from "../Git/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { which } from "../util/which.ts"
import { Needs } from "./Needs.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Whether the configured agent can serve the uses. An agent that cannot run is only a warning while nothing uses it. */
export const agent = Effect.gen(function* () {
  const configured = yield* TraitsConfig.CurrentTraitsConfig.useSync((config) => config.agent)
  const uses = yield* Needs
  if (configured === undefined) {
    return { issues: Array.map(uses, (use) => PreflightIssue.cases.AgentUnconfigured.make({ use })), warnings: [] }
  }
  const { command } = TraitsConfig.resolveAgent(configured)
  const { root } = yield* GitRoot
  const executable = yield* which(command, root)
  if (Option.isSome(executable)) {
    return { issues: [], warnings: [] }
  }
  return {
    issues: Array.map(uses, (use) => PreflightIssue.cases.AgentNotExecutable.make({ command, use })),
    warnings: Array.isReadonlyArrayEmpty(uses) ? [PreflightIssue.cases.AgentNotExecutable.make({ command })] : []
  }
}).pipe(Effect.withSpan("Preflight.agent"))
