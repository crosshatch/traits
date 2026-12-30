import type * as Effect from "effect/Effect"

import { ProjectLock } from "./ProjectLock.ts"

/** Runs the effect while holding the lock on the key. */
export const withLock =
  (key: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    ProjectLock.use((lock) => effect.pipe(lock.withLock(key)))
