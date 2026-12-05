import { Effect, Option, String } from "effect"

import { run } from "./run.ts"

/** The latest commit reachable from a revision that added any of the pathspecs, with the paths it added; none when no commit did. */
export const lastAdded = Effect.fnUntraced(function* (revision: string, pathspecs: ReadonlyArray<string>) {
  const output = yield* run([
    "log",
    "-1",
    "--format=%H",
    "--name-only",
    "--diff-filter=A",
    revision,
    "--",
    ...pathspecs
  ])
  // The commit hash, a blank line, then the paths.
  const [commit, , ...paths] = String.linesIterator(output)
  return commit === undefined ? Option.none() : Option.some({ commit, paths })
})
