import { RpcGroup } from "effect/rpc"

import { Shutdown } from "./methods/shutdown.ts"
import { Status } from "./methods/status.ts"

/** Every RPC the daemon serves. */
export class DaemonRpcGroup extends RpcGroup.make(Status, Shutdown) {}
