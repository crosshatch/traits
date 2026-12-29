import { Command } from "effect/cli"

import { allowance, dotenv, Verbose } from "../../Flags.ts"
import * as Handler from "../../Handler.ts"

const params = {
  allowance,
  dotenv
}

export type Args = Command.Command.Config.Infer<typeof params>

export const tensions = Command.make("tensions", params).pipe(
  Command.withShortDescription("Find tensions between traits that duplicate, contradict or overlap one another."),
  Command.withDescription(
    "A tension is a duplicate, contradiction or overlap that warrants revising one or both traits. Traits asks the decision model how each pair of traits relates, and saves every answer, so a later run asks only about traits changed since. Pairs at or below 50% confidence are shown as uncertain. Use --verbose to see saved dismissal reasons. To resolve them, ask an agent connected to the Traits MCP server, which revises the traits through evolve with your approval. Exits with 1 when tensions remain, 2 when some pairs could not be compared, and 3 when the setup has to be fixed."
  ),
  Command.withHandler(Handler.lazy(() => import("./handle.ts"))),
  Command.withGlobalFlags([Verbose])
)
