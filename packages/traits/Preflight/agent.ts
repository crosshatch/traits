import { Array, Effect, Option } from "effect"

import { GitRoot } from "../Git/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { which } from "../util/which.ts"
import { Needs } from "./Needs.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Whether the configured agent can serve the uses. An agent that cannot run is only a warning while nothing uses it. */
export const agent = Effect.gen(function* () {
  const config = yield* TraitsConfig.CurrentTraitsConfig
  const uses = yield* Needs
  if (config.agent === undefined) {
    return { issues: Array.map(uses, (use) => PreflightIssue.cases.AgentUnconfigured.make({ use })), warnings: [] }
  }
  const configured = TraitsConfig.resolveAgent(config.agent)
  const { root } = yield* GitRoot
  const { command } = configured
  const executable = yield* which(command, root)
  if (Option.isSome(executable)) {
    const unsupported = Array.filter(uses, (use) => configured[use.permission] === undefined)
    return {
      issues: Array.map(unsupported, (use) => PreflightIssue.cases.AgentUnsupported.make({ use })),
      warnings: []
    }
  }
  return {
    issues: Array.map(uses, (use) => PreflightIssue.cases.AgentNotExecutable.make({ command, use })),
    warnings: Array.isReadonlyArrayEmpty(uses) ? [PreflightIssue.cases.AgentNotExecutable.make({ command })] : []
  }
}).pipe(Effect.withSpan("Preflight.agent"))
