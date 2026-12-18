import { Array, Context, Effect, FileSystem, Function, Layer, PathFilter, pipe, String } from "effect"

import * as GitFiles from "./Git/GitFiles.ts"
import { GitRoot } from "./Git/GitRoot.ts"
import * as GlobPatterns from "./schema/GlobPatterns.ts"
import { isTraitFilePath } from "./Trait/TraitFilePath.ts"
import { CurrentTraitsConfig } from "./TraitsConfig/index.ts"

const sorted = (paths: Iterable<string>) => Array.sort(new Set(paths), String.Order)

const covering = (patterns: ReadonlyArray<GlobPatterns.GlobPattern>) => {
  if (!Array.isReadonlyArrayNonEmpty(patterns)) {
    return Function.constFalse
  }
  const matches = GlobPatterns.matcher(patterns)
  return (path: string) => {
    const names = pipe(path, String.split("/"))
    return Array.some(names, (_, index) => matches(pipe(names, Array.take(index + 1), Array.join("/"))))
  }
}

/** The workspace-relative paths of the files to check, and of the files that hold the traits to check them against, each list sorted. The files are those Git tracks or would track, narrowed by include and exclude, and the traits are the trait files among them along with those whitelist adds. */
export const list = Effect.gen(function* () {
  const { include, whitelist, exclude, gitignore } = yield* CurrentTraitsConfig
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const { listed, whitelisted } = yield* Effect.all(
    {
      listed: GitFiles.list({ gitignore }),
      whitelisted: Array.isReadonlyArrayNonEmpty(whitelist)
        ? fs.glob(
            PathFilter.select(
              Array.flatMap(whitelist, (pattern) => [pattern, `${pattern}/**`]),
              { dot: true }
            ),
            { root }
          )
        : Effect.succeed(Array.empty<string>())
    },
    { concurrency: "unbounded" }
  )
  const included = include === undefined ? Function.constTrue : covering(include)
  const excluded = covering(exclude)
  const files = sorted(Array.filter(listed, (path) => included(path) && !excluded(path)))
  const traitFiles = sorted(
    Array.filter([...files, ...whitelisted], (path) => isTraitFilePath(path) && !excluded(path))
  )
  return { files, traitFiles }
}).pipe(Effect.withSpan("WorkspaceFiles.list"))

/** What list found, kept for the layers built together with this one, so that they read the same listing. */
export class WorkspaceFiles extends Context.Service<WorkspaceFiles, Effect.Success<typeof list>>()(
  "traits/WorkspaceFiles"
) {}

export const layer = Layer.effect(WorkspaceFiles, list)
