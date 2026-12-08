import { NodeSocketServer } from "@effect/platform-node"
import { Deferred, Effect, FileSystem, Layer, Schema as S, Scope } from "effect"
import { RpcSerialization, RpcServer } from "effect/rpc"
import { SocketServer } from "effect/socket"

import { isAddressInUse } from "../util/socket/isAddressInUse.ts"
import { cleanupLock } from "./cleanupLock.ts"
import * as DaemonClient from "./DaemonClient.ts"
import { DaemonPaths } from "./DaemonPaths.ts"
import { DaemonRpcGroup } from "./DaemonRpcGroup.ts"
import { DaemonStop } from "./DaemonStop.ts"
import { shutdown } from "./methods/shutdown.ts"
import { status } from "./methods/status.ts"

/** Another daemon already listens at the address. */
export class DaemonRunningError extends S.TaggedError<DaemonRunningError>()("DaemonRunningError", {
  address: S.String
}) {
  override get message() {
    return `A daemon is already listening at ${this.address}.`
  }
}

/**
 * Runs the daemon in this process until it is asked to stop or the process is interrupted, then releases its address.
 * Fails with `DaemonRunningError` when another daemon already listens.
 *
 * The address itself is the lock: only one process can listen at it, and the operating system releases it when that
 * process exits. A Unix socket outlives a daemon that crashed, though, so one that no longer accepts connections is
 * removed and the address tried again.
 */
export const serve = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const { address } = yield* DaemonPaths
  const bind = NodeSocketServer.make({ path: address })
  const running = DaemonRunningError.make({ address })
  const stop = yield* Deferred.make<void>()
  yield* Effect.gen(function* () {
    const scope = yield* Effect.scope
    const server = yield* bind.pipe(
      Effect.catchIf(
        isAddressInUse,
        Effect.fn(function* () {
          // A named pipe is gone once its process is, so one in use is always a running daemon.
          if (process.platform === "win32") return yield* running
          if (yield* DaemonClient.isReachable(address)) return yield* running
          return yield* Effect.scoped(
            Effect.gen(function* () {
              yield* cleanupLock(`${address}.lock`)
              // Another process may have cleaned up and listened while this one waited for the lock.
              if (yield* DaemonClient.isReachable(address)) return yield* running
              yield* fs.remove(address).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.void))
              // The server outlives this inner scope; only the lock is released when it closes.
              return yield* bind.pipe(Effect.provideService(Scope.Scope, scope))
            })
          )
        })
      )
    )
    yield* Effect.logInfo(`The daemon (pid ${process.pid}) is listening at ${address}.`)
    // The server runs until the stop signal, or until it fails, which then fails the daemon too instead of leaving it
    // holding the address without answering.
    yield* RpcServer.make(DaemonRpcGroup).pipe(
      Effect.provide(
        Layer.mergeAll(DaemonRpcGroup.toLayer({ status, shutdown }), RpcServer.layerProtocolSocketServer).pipe(
          Layer.provide([
            RpcSerialization.layerNdjson,
            Layer.succeed(SocketServer.SocketServer, server),
            Layer.succeed(DaemonStop, stop)
          ])
        )
      ),
      Effect.raceFirst(
        Deferred.await(stop).pipe(
          // Lets the reply to the request that stopped the daemon reach its client before the connections close.
          Effect.andThen(Effect.sleep("100 millis"))
        )
      )
    )
  }).pipe(Effect.scoped)
  yield* Effect.logInfo(`The daemon (pid ${process.pid}) has stopped.`)
})
