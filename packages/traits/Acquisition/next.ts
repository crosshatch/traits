import * as Effect from "effect/Effect"

import type { WorkspaceDirectory } from "../schema/index.ts"
import { analyze } from "./analyze.ts"
import { reconcile } from "./reconcile.ts"

/**
 * The next trait to review, with how it fits the project, and how many are left without a ruling. Candidates are
 * taken in path order, one at a time, so that each is compared with the rulings given before it. Rulings that no
 * longer apply are dropped from the configuration on the way.
 */
export const next = Effect.fn("Acquisition.next")(function* (directory?: WorkspaceDirectory) {
  const { pending, unreadable, removed } = yield* reconcile(directory)
  const [candidate] = pending
  const analysis = candidate === undefined ? undefined : yield* analyze(candidate)
  return { remaining: pending.length, unreadable, removed, ...(analysis && { analysis }) }
})
