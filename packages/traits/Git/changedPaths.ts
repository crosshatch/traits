import { Array, Effect, flow, String } from "effect"

import { nonEmptyLines } from "../util/nonEmptyLines.ts"
import { run, type RunOptions } from "./run.ts"

/** The paths, within the pathspecs, that the working tree changed since a commit, with their status letters; renames are shown as additions and removals. */
export const changedPaths = (commit: string, pathspecs: ReadonlyArray<string>, options?: RunOptions) =>
  run(["diff", "--name-status", "--no-renames", commit, "--", ...pathspecs], options).pipe(
    Effect.map(
      flow(
        nonEmptyLines,
        Array.flatMap((line) => {
          const [status, path] = String.split(line, "\t")
          return status?.trim() && path ? [{ status, path }] : []
        })
      )
    )
  )
