import { Config, Context, Effect, FileSystem, Layer, Option, Path, Schema as S } from "effect"
import { ChildProcessSpawner } from "effect/process"

import { findMainRoot } from "../util/git/findMainRoot.ts"

/** The workspace's absolute paths: the root of its repository, and its traits directory with what that holds. */
export class LocalPaths extends Context.Service<
  LocalPaths,
  {
    /** The root of the Git repository or worktree the workspace belongs to. */
    readonly root: string
    /** The workspace directory holding trait files and the configuration. */
    readonly directory: string
    /** The workspace configuration file, beside the trait files. */
    readonly config: string
    /** The file recording what each declared source's collection of traits was last updated to. */
    readonly sourcesLock: string
    /** Local state, such as remembered decisions; it ignores itself in Git. */
    readonly cache: string
    /** The root of the repository's main working tree, or none when it has none, as with a bare repository. It is the workspace root itself unless the workspace is a linked worktree, where it is the checkout the worktree was added from, and where files that Git ignores, such as .env, usually live. Git is asked when this is first used, and only then, rather than when the workspace's other paths are found. */
    readonly mainRoot: Effect.Effect<Option.Option<string>>
  }
>()("traits/local/LocalPaths") {}

/** The starting directory is not inside a Git repository or worktree, so there is no workspace root to find. */
export class WorkspaceRootError extends S.TaggedError<WorkspaceRootError>()("WorkspaceRootError", {
  /** The directory the search for a Git root started from. */
  start: S.String.annotateKey({ description: "The directory the search for a Git root started from." })
}) {
  override get message() {
    return `${this.start} is not inside a Git repository, so the traits workspace root cannot be found.`
  }
}

/** The workspace's traits directory is missing or unreadable. */
export class WorkspaceDirectoryError extends S.TaggedError<WorkspaceDirectoryError>()("WorkspaceDirectoryError", {
  /** The traits directory that could not be resolved. */
  path: S.String.annotateKey({ description: "The traits directory that could not be resolved." }),
  /** The underlying file system failure. */
  cause: S.Defect().annotateKey({ description: "The underlying file system failure." })
}) {
  override get message() {
    return `Could not find the traits directory at ${this.path}.`
  }
}

/** Finds the paths of the workspace containing this directory: the root of its Git repository or worktree, and its existing traits directory, which is traits/ at that root unless TRAITS_DIRECTORY names another, so trait files and their configuration can be kept outside the repository being checked. It never creates the directory. */
export const find = Effect.fnUntraced(function* (start: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  // .git is a directory in a repository and a file in a linked worktree or submodule; either marks the root.
  let root = yield* fs.realPath(start).pipe(Effect.mapError(() => WorkspaceRootError.make({ start })))
  while (!(yield* fs.exists(path.join(root, ".git")).pipe(Effect.orElseSucceed(() => false)))) {
    const parent = path.dirname(root)
    if (parent === root) {
      return yield* WorkspaceRootError.make({ start })
    }
    root = parent
  }
  const outside = yield* Config.option(Config.NonEmptyString("TRAITS_DIRECTORY"))
  const traits = Option.match(outside, {
    onNone: () => path.join(root, "traits"),
    onSome: (directory) => path.resolve(start, directory)
  })
  const directory = yield* fs
    .realPath(traits)
    .pipe(Effect.mapError((cause) => WorkspaceDirectoryError.make({ path: traits, cause })))
  return yield* make(root, directory)
})

/** The paths of the workspace containing the current working directory, so it works from any subdirectory. */
export const layer = Effect.gen(function* () {
  const path = yield* Path.Path
  return yield* find(path.resolve())
}).pipe(Layer.effect(LocalPaths))

/** The paths of a workspace with this root and traits directory, as they are, without looking for either. */
export const make = Effect.fnUntraced(function* (root: string, directory: string) {
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const mainRoot = yield* findMainRoot(root).pipe(
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    Effect.cached
  )
  return LocalPaths.of({
    root,
    directory,
    config: path.join(directory, "config.json"),
    sourcesLock: path.join(directory, "sources.lock.json"),
    cache: path.join(directory, ".cache"),
    mainRoot
  })
})
