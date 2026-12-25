import { Command } from "effect/cli"

import { dotenv } from "../../Flags.ts"
import * as Handler from "../../Handler.ts"

const flags = { dotenv }

export type Args = Command.Command.Config.Infer<typeof flags>

export const mcp = Command.make("mcp", flags).pipe(
  Command.withShortDescription("Start the Traits MCP server over stdio."),
  Command.withDescription(
    "Runs the Traits MCP server over standard input and output, for an agent to check files against traits."
  ),
  Command.withHandler(Handler.lazy(() => import("./handle.ts")))
)
