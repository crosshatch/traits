import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import type { WorkspaceDirectory } from "../schema/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import { survey } from "./survey.ts"

/**
 * Where every trait file from outside the project's own files stands, after dropping from the lock file the
 * rulings that no longer apply. Their files are still listed as removed, so the caller can report them.
 */
export const reconcile = Effect.fn("Acquisition.reconcile")(function* (directory?: WorkspaceDirectory) {
  const status = yield* survey(directory)
  if (Array.isReadonlyArrayNonEmpty(status.removed)) {
    yield* TraitsLock.update(TraitsLock.withoutRulings(status.removed))
  }
  return status
})
