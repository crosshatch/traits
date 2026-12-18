import { Context, Effect, Layer } from "effect"
import { McpProtocol, type McpSchema, McpServer, type Tool } from "effect/ai"

import * as Budget from "../Budget/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as Evaluate from "./Evaluate.ts"
import { instructions } from "./instructions.ts"

type Services = Exclude<Tool.Requirements<typeof Evaluate.Evaluate>, McpSchema.McpServerClient>

export const registrations = McpServer.toolkit(Evaluate.toolkit).pipe(
  Layer.provide(
    McpServer.middleware<{ readonly provides: Services }>()(
      Effect.context<Services>().pipe(
        Effect.map(Context.pick(...Evaluate.services)),
        Effect.map((context) => (effect) => Effect.provide(effect, context))
      )
    ).layer
  ),
  Layer.provide(Evaluate.layer)
)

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
