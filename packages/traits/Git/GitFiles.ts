import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { flow, pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Result from "effect/Result"
import * as String from "effect/String"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import { GitRoot } from "./GitRoot.ts"

/** Whether a root-relative path lies in Git metadata or a nested worktree. Git treats these names case-insensitively. */
export const isInternal = (path: string) => /(?:^|\/)(?:\.git|\.worktrees)(?:\/|$)/iu.test(path)

/** What Git lists for the project: the root-relative paths of the files it tracks or would track, and of its submodules, which are the gitlink entries of its index. Files that .gitignore rules ignore are left out, and so are the contents of submodules. */
export const listing = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const run = (args: ReadonlyArray<string>) =>
    ChildProcess.make("git", ["-C", root, "ls-files", "-z", ...args]).pipe(
      ProcessUtil.run,
      ProcessUtil.checked,
      Effect.map(flow(String.split("\0"), Array.filter(String.isNonEmpty)))
    )
  const { staged, untracked, deleted } = yield* Effect.all(
    {
      staged: run(["--stage"]),
      untracked: run(["--others", "--exclude-standard"]),
      deleted: run(["--deleted"])
    },
    { concurrency: "unbounded" }
  )
  const entries = Array.filterMap(staged, (entry) => {
    const separator = pipe(entry, String.indexOf("\t"), Option.getOrUndefined)
    return separator === undefined
      ? Result.failVoid
      : Result.succeed({
          gitlink: String.startsWith(entry, "160000 "),
          path: String.slice(entry, separator + 1)
        })
  })
  const paths = (gitlink: boolean) =>
    Array.map(
      Array.filter(entries, (entry) => entry.gitlink === gitlink),
      (entry) => entry.path
    )
  const gone = new Set(deleted)
  return {
    files: Array.filter(
      [...paths(false), ...untracked],
      (path) => !pipe(path, String.endsWith("/")) && !gone.has(path)
    ),
    submodules: paths(true)
  }
}).pipe(Effect.withSpan("GitFiles.listing"))

/** The root-relative paths of the project's submodules, which are the gitlink entries of its index. */
export const submodules = Effect.map(listing, (result) => result.submodules)

/** The root-relative paths of the files Git tracks or would track in the repository, which leaves out the contents of submodules. Files that .gitignore rules ignore are left out. */
export const list = Effect.map(listing, (result) => result.files)
