import { Context, type Deferred } from "effect"

/** The signal that stops the running daemon. The first request to stop it wins; later ones change nothing. */
export class DaemonStop extends Context.Service<DaemonStop, Deferred.Deferred<void>>()("traits/Daemon/DaemonStop") {}
