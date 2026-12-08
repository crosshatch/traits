import * as ChildProcess from "node:child_process"
import * as Fs from "node:fs"
import * as Net from "node:net"
import { isSea } from "node:sea"

import { NodeSocket } from "@effect/platform-node"
import { Effect, Layer, Schedule, Schema as S } from "effect"
import { CliError } from "effect/cli"
import { RpcClient, RpcSerialization } from "effect/rpc"

import { DaemonPaths } from "./DaemonPaths.ts"
import { DaemonRpcGroup } from "./DaemonRpcGroup.ts"

/** No daemon could be started, or none answered in time. */
export class DaemonStartError extends S.TaggedError<DaemonStartError>()("DaemonStartError", {
  reason: S.String,
  log: S.String
}) {
  override get message() {
    return `The daemon could not be started: ${this.reason} Its output is in ${this.log}.`
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}

/**
 * Whether something accepts connections at an address. An address that answers neither way within a second is taken
 * to be reachable, so a daemon that is busy is never mistaken for one that is gone.
 */
export const isReachable = (address: string) =>
  Effect.callback<boolean>((resume) => {
    const socket = Net.createConnection({ path: address })
    socket.once("connect", () => {
      socket.destroy()
      resume(Effect.succeed(true))
    })
    socket.once("error", () => {
      socket.destroy()
      resume(Effect.succeed(false))
    })
    return Effect.sync(() => socket.destroy())
  }).pipe(Effect.timeoutOrElse({ duration: "1 second", orElse: () => Effect.succeed(true) }))

/**
 * The command that runs this traits CLI's daemon in the foreground: the executable itself once it is bundled, or else
 * Node.js with the script it was started with.
 */
const command = (): readonly [string, ReadonlyArray<string>] => {
  const args = ["daemon", "--foreground"]
  const script = process.argv[1]
  return isSea() || script === undefined
    ? [process.execPath, args]
    : [process.execPath, [...process.execArgv, script, ...args]]
}

/**
 * Starts this traits CLI's daemon as a process of its own, which outlives this one, with its output appended to the
 * daemon log. Whether it then listens, or finds another daemon already does, is for the caller to check.
 */
export const spawn = Effect.gen(function* () {
  const { log } = yield* DaemonPaths
  const [executable, args] = command()
  yield* Effect.try({
    try: () => {
      const output = Fs.openSync(log, "a")
      try {
        const child = ChildProcess.spawn(executable, args, {
          detached: true,
          stdio: ["ignore", output, output],
          windowsHide: true
        })
        // A child that fails to start reports it as an event; the caller sees it never listen instead.
        child.on("error", () => {})
        child.unref()
      } finally {
        Fs.closeSync(output)
      }
    },
    catch: (cause) => DaemonStartError.make({ reason: String(cause), log })
  })
})

const connect = Effect.fnUntraced(function* (address: string) {
  const protocol = yield* Layer.build(
    RpcClient.layerProtocolSocket().pipe(
      Layer.provide([NodeSocket.layerNet({ path: address }), RpcSerialization.layerNdjson])
    )
  )
  return yield* RpcClient.make(DaemonRpcGroup).pipe(Effect.provide(protocol))
})

const within = (reason: string) =>
  Effect.timeoutOrElse({
    duration: "5 seconds",
    orElse: () =>
      Effect.gen(function* () {
        const { log } = yield* DaemonPaths
        return yield* DaemonStartError.make({ reason, log })
      })
  })

const waitUntilReachable = (address: string, reachable: boolean) =>
  isReachable(address).pipe(
    Effect.repeat({ until: (answer) => answer === reachable, schedule: Schedule.spaced("50 millis") }),
    within(
      reachable
        ? `Nothing listened at ${address} within 5 seconds.`
        : `The daemon at ${address} did not stop within 5 seconds.`
    )
  )

/** The status of the daemon at an address, over a connection of its own. */
export const status = (address: string) =>
  connect(address).pipe(
    Effect.flatMap((client) => client.status()),
    Effect.scoped
  )

/** Stops the daemon, if one runs, and waits until its address is free. Says whether one was running. */
export const stop = Effect.gen(function* () {
  const { address } = yield* DaemonPaths
  if (!(yield* isReachable(address))) return false
  yield* connect(address).pipe(
    Effect.flatMap((client) => client.shutdown()),
    Effect.scoped,
    // The connection may close before the reply arrives, which is as good as one.
    Effect.ignore
  )
  yield* waitUntilReachable(address, false)
  return true
})

/** Starts the daemon of this traits executable, detached, unless one runs, and returns its status. */
export const start = Effect.gen(function* () {
  const { address } = yield* DaemonPaths
  if (!(yield* isReachable(address))) {
    yield* spawn
    yield* waitUntilReachable(address, true)
  }
  return yield* status(address)
})

/**
 * Stops the daemon, if one runs, and starts this traits executable's daemon in its place, so that it runs this
 * version. Returns the new daemon's status.
 */
export const restart = Effect.gen(function* () {
  yield* stop
  return yield* start
})
