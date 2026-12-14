import { Context, String, pipe, Effect, FileSystem, Layer, Option, Path, Schema as S } from "effect"
import { CliError } from "effect/cli"

import * as GitRun from "./GitRun.ts"

/** The Git repository or worktree the process works in. */
export class GitRoot extends Context.Service<
  GitRoot,
  {
    /** The root of the Git repository or worktree containing the directory it was found from. */
    readonly root: string
    /** The root of the repository's main working tree, or undefined when it has none, as with a bare repository. It is the root itself unless that is a linked worktree, where it is the checkout the worktree was added from, and where files that Git ignores, such as .env, usually live. */
    readonly main: string | undefined
  }
>()("traits/Git/GitRoot") {}

/** The starting directory is not inside a Git repository or worktree, so there is no root to find. */
export class GitRootError extends S.TaggedError<GitRootError>()("GitRootError", {
  start: S.String.annotateKey({ description: "The directory the search for a Git root started from." })
}) {
  override get message() {
    return `${this.start} is not inside a Git repository or worktree.`
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}

/** The Git root containing the current working directory, so it works from any subdirectory. */
export const layer = Layer.effect(
  GitRoot,
  Effect.gen(function* () {
    const path = yield* Path.Path
    const fs = yield* FileSystem.FileSystem
    const start = path.resolve()
    let root = yield* fs.realPath(start).pipe(Effect.mapError(() => GitRootError.make({ start })))
    while (!(yield* fs.exists(path.join(root, ".git")).pipe(Effect.orElseSucceed(() => false)))) {
      const parent = path.dirname(root)
      if (parent === root) {
        return yield* GitRootError.make({ start })
      }
      root = parent
    }
    const listed = yield* GitRun.run(root, ["worktree", "list", "--porcelain"]).pipe(Effect.option)
    const main = Option.map(listed, (stdout) => {
      const [first, second] = pipe(stdout, String.split("\n"))
      return first === undefined || second === "bare" || !pipe(first, String.startsWith("worktree "))
        ? undefined
        : pipe(first, String.slice("worktree ".length))
    }).pipe(Option.getOrUndefined)
    return { root, main }
  })
)
