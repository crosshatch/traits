import { Predicate } from "effect"
import type { SocketServer } from "effect/socket"

/** Whether a socket server failed to open because another process already listens at its address. */
export const isAddressInUse = (error: SocketServer.SocketServerError) =>
  error.reason._tag === "SocketServerOpenError" &&
  Predicate.hasProperty(error.reason.cause, "code") &&
  error.reason.cause.code === "EADDRINUSE"
