import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"

import * as DaemonClient from "../../Daemon/DaemonClient.ts"
import { DaemonPaths } from "../../Daemon/DaemonPaths.ts"
import type { DaemonStatus } from "../../Daemon/methods/status.ts"
import { serve } from "../../Daemon/serve.ts"

const describe = ({ pid, version }: DaemonStatus) => `The daemon (traits v${version}, pid ${pid}) is running.`

const status = Command.make("status").pipe(
  Command.withDescription("Says whether the daemon is running, and its version and process if it is."),
  Command.withHandler(
    Effect.fnUntraced(function* () {
      const { address } = yield* DaemonPaths
      if (!(yield* DaemonClient.isReachable(address))) return yield* Console.log("The daemon is not running.")
      const running = yield* DaemonClient.status(address)
      yield* Console.log(describe(running))
    })
  )
)

const stop = Command.make("stop").pipe(
  Command.withDescription("Stops the daemon, if it is running."),
  Command.withHandler(
    Effect.fnUntraced(function* () {
      const stopped = yield* DaemonClient.stop
      yield* Console.log(stopped ? "The daemon has stopped." : "The daemon is not running.")
    })
  )
)

const restart = Command.make("restart").pipe(
  Command.withDescription("Stops the daemon, if it is running, and starts this version of it in its place."),
  Command.withHandler(
    Effect.fnUntraced(function* () {
      const running = yield* DaemonClient.restart
      yield* Console.log(describe(running))
    })
  )
)

export const daemon = Command.make("daemon", {
  foreground: Flag.Boolean("foreground").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Runs the daemon in this process until it is stopped, instead of detached in the background.")
  )
}).pipe(
  Command.withDescription(
    "Starts the daemon that keeps the user's traits, unless it is running already. Every project reaches the same one."
  ),
  Command.withHandler(
    Effect.fnUntraced(function* ({ foreground }) {
      if (foreground) {
        return yield* serve.pipe(Effect.catchTag("DaemonRunningError", (error) => Console.log(error.message)))
      }
      const running = yield* DaemonClient.start
      yield* Console.log(describe(running))
    })
  ),
  Command.withSubcommands([status, stop, restart])
)
