import { Effect, Schema as S } from "effect"
import { Rpc } from "effect/rpc"

import PackageJson from "../../package.json" with { type: "json" }

export type DaemonStatus = typeof DaemonStatus.Type
export const DaemonStatus = S.Struct({
  version: S.String.annotateKey({ description: "The version of traits the daemon runs." }),
  pid: S.Int
}).annotate({
  description: "The running daemon: its version, and its process."
})

export const Status = Rpc.make("status", {
  success: DaemonStatus
})

export const status = Effect.fn(function* () {
  return { version: PackageJson.version, pid: process.pid }
})
