import { Array, Effect, flow, String } from "effect"

import { nonEmptyLines } from "../util/nonEmptyLines.ts"
import { run } from "./run.ts"

/** The paths, within the pathspecs, that the working tree changed since a commit, with their status letters; renames are shown as additions and removals. */
export const changedPaths = (commit: string, pathspecs: ReadonlyArray<string>) =>
  run(["diff", "--name-status", "--no-renames", commit, "--", ...pathspecs]).pipe(
    Effect.map(
      flow(
        nonEmptyLines,
        Array.flatMap((line) => {
          const [status, path] = String.split(line, "\t")
          return status !== undefined &&
            String.isNonEmpty(String.trim(status)) &&
            path !== undefined &&
            String.isNonEmpty(path)
            ? [{ status, path }]
            : []
        })
      )
    )
  )
