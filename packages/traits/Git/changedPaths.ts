import { Array, Effect, flow, String } from "effect"

import { run, type RunOptions } from "./run.ts"

/** The paths, within the pathspecs, that the working tree changed since a commit, with their status letters; renames are shown as additions and removals. */
export const changedPaths = (commit: string, pathspecs: ReadonlyArray<string>, options?: RunOptions) =>
  run(["diff", "--name-status", "--no-renames", commit, "--", ...pathspecs], options).pipe(
    Effect.map(
      flow(
        String.linesIterator,
        Array.fromIterable,
        Array.map((line) => {
          const [status = "", path = ""] = String.split(line, "\t")
          return { status, path }
        })
      )
    )
  )
