import * as CliError from "effect/cli/CliError"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { GitCommitHash } from "../schema/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"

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
export class GitRootError extends S.TaggedError<GitRootError, { readonly brand: unique symbol }>()("GitRootError", {
  start: S.String.annotateKey({ description: "The directory the search for a Git root started from." })
}) {
  override get message() {
    return `${this.start} is not inside a Git repository or worktree.`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

export class InvalidWorktreeListError extends S.TaggedError<
  InvalidWorktreeListError,
  { readonly brand: unique symbol }
>()("InvalidWorktreeListError", {
  root: S.String
}) {
  override get message() {
    return `Git returned an invalid worktree listing for ${this.root}.`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

/** The Git root containing the current working directory, so it works from any subdirectory. */
export const layer = Effect.gen(function* () {
  const path = yield* Path.Path
  const fs = yield* FileSystem.FileSystem
  const start = path.resolve()
  let root = yield* fs.realPath(start)
  while (!(yield* fs.exists(path.join(root, ".git")))) {
    const parent = path.dirname(root)
    if (parent === root) {
      return yield* GitRootError.make({ start })
    }
    root = parent
  }
  // Git lists the main worktree first. NUL delimiters preserve paths containing newlines.
  const stdout = yield* ChildProcess.make("git", ["-C", root, "worktree", "list", "--porcelain", "-z"]).pipe(
    ProcessUtil.run,
    ProcessUtil.checked
  )
  const [first, second] = String.split(stdout, "\0")
  const main = pipe(first, String.slice("worktree ".length), path.normalize)
  if (!String.startsWith(first, "worktree ") || !path.isAbsolute(main)) {
    return yield* InvalidWorktreeListError.make({ root })
  }
  if (second === "bare") {
    return { root, main: undefined }
  }
  if (
    second === undefined ||
    !String.startsWith(second, "HEAD ") ||
    !pipe(String.slice(second, "HEAD ".length), S.is(GitCommitHash))
  ) {
    return yield* InvalidWorktreeListError.make({ root })
  }
  return { root, main }
}).pipe(Layer.effect(GitRoot))
