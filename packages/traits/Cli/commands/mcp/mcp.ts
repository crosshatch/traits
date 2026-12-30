import * as Command from "effect/cli/Command"

import { lazyDefault } from "../../../util/lazyDefault.ts"
import { dotenv } from "../../Flags.ts"

const params = { dotenv }

export type Args = Command.Command.Config.Infer<typeof params>

export const mcp = Command.make("mcp", params).pipe(
  Command.withShortDescription("Start the Traits MCP server over stdio."),
  Command.withDescription(
    "Runs the Traits MCP server over standard input and output, for an agent to check files against traits."
  ),
  Command.withHandler(lazyDefault(() => import("./handle.ts")))
)
