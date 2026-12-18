import { Effect, Layer, Logger } from "effect"
import { Command } from "effect/cli"

import * as GitRoot from "../../Git/GitRoot.ts"
import * as Mcp from "../../Mcp/index.ts"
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
      Mcp.layer.pipe(
        Layer.provide(EnvFile.layer({ dotenv })),
        Layer.provide(
          TraitsState.layerFromFs.pipe(
            Layer.provide(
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
