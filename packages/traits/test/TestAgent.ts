import * as Effect from "effect/Effect"

import { Agent } from "../Agent/index.ts"

/** Test doubles do not spawn a subprocess or own terminal output. */
export const make = (run: (typeof Agent.Service)["run"]) =>
  Agent.of({ displayName: undefined, wasSpawned: Effect.succeed(false), run })

export const unexpected = make(() => Effect.die("Unexpected agent call"))
