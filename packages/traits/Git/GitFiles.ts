import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import { flow, pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Result from "effect/Result"
import * as String from "effect/String"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import { GitRoot } from "./GitRoot.ts"

/** Whether a root-relative path lies in Git metadata or a nested worktree. Git treats these names case-insensitively. */
export const isInternal = (path: string) => /(?:^|\/)(?:\.git|\.worktrees)(?:\/|$)/iu.test(path)

/** What Git lists for the project, as the operation under way found it: the root-relative paths of the files it tracks or would track, and of its submodules, which are the gitlink entries of its index. Files that .gitignore rules ignore are left out, and so are the contents of submodules. An operation that changes which files Git lists and carries on provides the layer to what follows with local set, which takes the listing again where a plain provide would reuse the one the operation began with. */
export class CurrentListing extends Context.Service<
  CurrentListing,
  {
    /** The files Git tracks or would track, leaving out those it lists as deleted and the contents of submodules. */
    readonly files: ReadonlyArray<string>
    /** The submodules, which are the gitlink entries of the index. */
    readonly submodules: ReadonlyArray<string>
  }
>()("traits/Git/GitFiles/CurrentListing") {}

/** Asks Git for the listing once, when the layer is built. */
export const layer = Effect.gen(function* () {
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
}).pipe(Effect.withSpan("GitFiles.listing"), Layer.effect(CurrentListing))
