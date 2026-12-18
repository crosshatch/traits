import { Array, Effect, Layer, Option, String } from "effect"
import { McpProtocol, type McpSchema, McpServer, type Tool } from "effect/ai"

import * as Budget from "../Budget/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as Preflight from "../Preflight/index.ts"
import * as TraitsVersion from "../TraitsVersion.ts"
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
  const [problem, notice] = yield* Effect.all(
    [
      Preflight.run.pipe(
        Effect.as(Option.none<string>()),
        Effect.catch(({ message }) =>
          Effect.succeedSome(
            `Traits cannot run until its setup is fixed. Tell the user now, before any other work, and fix what you can. evaluate checks the setup again on every call.\n\n${message}`
          )
        )
      ),
      TraitsVersion.updateNotice
    ],
    { concurrency: "unbounded" }
  )
  return Array.join([...Array.getSomes([problem, notice]), usage], "\n\n")
}).pipe(Effect.withSpan("Mcp.instructions"))

export const layer = instructions.pipe(
  Effect.map((instructions) =>
    McpServer.layerStdio({
      name: "traits",
      version: PackageJson.version,
      protocols: [McpProtocol.v2025_11_25, McpProtocol.v2025_06_18],
      registrations: registrations.pipe(Layer.provide(Budget.layer())),
      instructions
    })
  ),
  Layer.unwrap
)
