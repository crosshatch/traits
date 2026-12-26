import { Effect, Layer, Logger } from "effect"
import { McpProtocol, McpServer } from "effect/ai"

import { EnvFile, ProjectStore } from "../../../Local/index.ts"
import * as Mcp from "../../../Mcp/index.ts"
import PackageJson from "../../../package.json" with { type: "json" }
import type { Args } from "./mcp.ts"

export default Effect.fn("Cli.Mcp")(({ dotenv }: Args) =>
  Mcp.instructions.pipe(
    Effect.map((instructions) =>
      McpServer.layerStdio({
        name: "traits",
        version: PackageJson.version,
        protocols: [McpProtocol.v2025_11_25, McpProtocol.v2025_06_18],
        registrations: Mcp.layer.pipe(
          Layer.provide(ProjectStore.layer),
          Layer.catchTag("DatabaseError", () => Layer.empty)
        ),
        instructions,
        onStdinEnd: "interrupt"
      })
    ),
    Layer.unwrap,
    Layer.provide(EnvFile.layer(dotenv)),
    Layer.launch,
    Effect.provideService(Logger.LogToStderr, true)
  )
)
