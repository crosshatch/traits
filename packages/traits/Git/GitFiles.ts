import { Array, Effect, flow, Option, pipe, Result, String } from "effect"
import { ChildProcess } from "effect/process"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import { GitRoot } from "./GitRoot.ts"

/** Whether a root-relative path lies in Git metadata or a nested worktree. Git treats these names case-insensitively. */
export const isInternal = (path: string) => /(?:^|\/)(?:\.git|\.worktrees)(?:\/|$)/iu.test(path)

/** The root-relative paths of the files Git tracks or would track in the repository, which leaves out the contents of submodules. With gitignore off, the files that .gitignore rules ignore are listed too. */
export const list = Effect.fn("GitFiles.list")(function* ({ gitignore }: { readonly gitignore: boolean }) {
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
      untracked: run(gitignore ? ["--others", "--exclude-standard"] : ["--others"]),
      deleted: run(["--deleted"])
    },
    { concurrency: "unbounded" }
  )
  const tracked = Array.filterMap(staged, (entry) => {
    const separator = String.indexOf(entry, "\t")
    return Option.isNone(separator) || String.startsWith(entry, "160000 ")
      ? Result.failVoid
      : Result.succeed(String.slice(entry, separator.value + 1))
  })
  const gone = new Set(deleted)
  return Array.filter([...tracked, ...untracked], (path) => !pipe(path, String.endsWith("/")) && !gone.has(path))
})
