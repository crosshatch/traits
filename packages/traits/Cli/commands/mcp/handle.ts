import * as McpProtocol from "effect/ai/McpProtocol"
import * as McpServer from "effect/ai/McpServer"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"

import { EnvFile, ProjectStore } from "../../../Local/index.ts"
import * as Mcp from "../../../Mcp/index.ts"
import PackageJson from "../../../package.json" with { type: "json" }
import type { Args } from "./mcp.ts"

export default Effect.fn("Cli.Mcp")((args: Args) =>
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
    Layer.provide(EnvFile.layer(args.dotenv)),
    Layer.launch,
    Effect.provideService(Logger.LogToStderr, true)
  )
)
