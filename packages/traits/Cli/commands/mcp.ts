import { Effect, Layer, Logger } from "effect"
import { McpProtocol, McpServer } from "effect/ai"
import { Command } from "effect/cli"

import * as Budget from "../../Budget/index.ts"
import * as GitRoot from "../../Git/GitRoot.ts"
import * as Mcp from "../../Mcp/index.ts"
import PackageJson from "../../package.json" with { type: "json" }
import * as TraitsJournal from "../../TraitsJournal/index.ts"
import * as TraitsState from "../../TraitsState/index.ts"
import * as Mutex from "../../util/Mutex.ts"
import * as EnvFile from "../EnvFile.ts"
import { dotenv } from "../Flags.ts"

export const mcp = Command.make("mcp", { dotenv }).pipe(
  Command.withShortDescription("Start the Traits MCP server over stdio."),
  Command.withDescription(
    "Runs the Traits MCP server over standard input and output, for an agent to check files against traits."
  ),
  Command.withHandler(
    Effect.fn("Cli.Mcp")(({ dotenv }) =>
      Mcp.instructions.pipe(
        Effect.map((instructions) =>
          McpServer.layerStdio({
            name: "traits",
            version: PackageJson.version,
            protocols: [McpProtocol.v2025_11_25, McpProtocol.v2025_06_18],
            registrations: Mcp.layer.pipe(Layer.provide(Budget.layer())),
            instructions
          })
        ),
        Layer.unwrap,
        Layer.provide(EnvFile.layer({ dotenv })),
        Layer.provide(
          Layer.merge(TraitsState.layerFromFs, TraitsJournal.layerFromFs).pipe(
            Layer.provideMerge(
              GitRoot.GitRoot.pipe(
                Effect.map(({ root }) => Mutex.layer(root)),
                Layer.unwrap
              )
            ),
            Layer.provideMerge(GitRoot.layer)
          )
        ),
        Layer.launch,
        Effect.provideService(Logger.LogToStderr, true)
      )
    )
  )
)
