import { Array, Effect } from "effect"

import type { WorkspaceDirectory } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { survey } from "./survey.ts"

/**
 * Where every trait file from outside the project's own files stands, after dropping from the configuration the
 * rulings that no longer apply. Their files are still listed as removed, so the caller can report them.
 */
export const reconcile = Effect.fn("Inheritance.reconcile")(function* (directory?: WorkspaceDirectory) {
  const status = yield* survey(directory)
  if (Array.isReadonlyArrayNonEmpty(status.removed)) {
    yield* TraitsConfig.updateInheritance(TraitsConfig.withoutRulings(status.removed))
  }
  return status
})
