import { Effect } from "effect"

import { nonEmptyLines } from "../util/nonEmptyLines.ts"
import { run, type RunOptions } from "./run.ts"

/** The paths, within the pathspecs, that any commit reachable from a revision added. */
export const addedPaths = (revision: string, pathspecs: ReadonlyArray<string>, options?: RunOptions) =>
  run(["log", "--format=", "--name-only", "--diff-filter=A", revision, "--", ...pathspecs], options).pipe(
    Effect.map(nonEmptyLines)
  )
