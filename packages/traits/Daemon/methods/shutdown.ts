import { Deferred, Effect } from "effect"
import { Rpc } from "effect/rpc"

import { DaemonStop } from "../DaemonStop.ts"

/**
 * Replies, then stops taking requests, releases the daemon's address, and exits. The connection may close before the
 * reply arrives, which a client takes as the daemon having stopped.
 */
export const Shutdown = Rpc.make("shutdown")

export const shutdown = Effect.fn(function* () {
  const stop = yield* DaemonStop
  yield* Deferred.succeed(stop, undefined)
})
