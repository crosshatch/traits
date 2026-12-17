import { Effect, Layer, String } from "effect"
import { McpProtocol, type McpSchema, McpServer, type Tool } from "effect/ai"

import PackageJson from "../package.json" with { type: "json" }
import * as Preflight from "../Preflight/index.ts"
import * as BudgetInit from "./Elicitations/BudgetInit.ts"
import * as Evaluate from "./Evaluate.ts"

type Services = Exclude<Tool.Requirements<typeof Evaluate.Evaluate>, McpSchema.McpServerClient>

const services = McpServer.middleware<{ readonly provides: Services }>()(
  Effect.map(Effect.context<Services>(), (context) => (effect) => Effect.provide(effect, context))
)

export const registrations = McpServer.toolkit(Evaluate.toolkit).pipe(
  Layer.provide(services.layer),
  Layer.provide(Evaluate.layer)
)

const usage = String.stripMargin(`
| Traits are the project's durable conventions, each with an assertion that files are checked against. Call evaluate every time a file or directory in the project changes, whether you changed it yourself or ran a command that may have, and before you report the work as done. Fix confirmed violations with minimal behavior-preserving edits, following the guidance returned for the violated trait, then call evaluate again until none remain. Do not weaken a trait to silence a finding.
`)

export const instructions = Effect.gen(function* () {
  const problem = yield* Preflight.run.pipe(
    Effect.as(undefined),
    Effect.catch(({ message }) => Effect.succeed(message))
  )
  return problem === undefined
    ? usage
    : `Traits cannot run until its setup is fixed. Tell the user now, before any other work, and fix what you can. evaluate checks the setup again on every call, so no restart is needed once it is fixed.\n\n${problem}\n\n${usage}`
}).pipe(Effect.withSpan("Mcp.instructions"))

export const layer = instructions.pipe(
  Effect.map((instructions) =>
    McpServer.layerStdio({
      name: "traits",
      version: PackageJson.version,
      protocols: [McpProtocol.v2025_11_25],
      registrations: registrations.pipe(Layer.provide(BudgetInit.layer)),
      instructions
    })
  ),
  Layer.unwrap
)
