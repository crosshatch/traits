import { Array, Context, Effect, FileSystem, Function, Layer, Path, PathFilter, pipe, String } from "effect"

import * as GitFiles from "./Git/GitFiles.ts"
import { GitRoot } from "./Git/GitRoot.ts"
import { GlobPatterns, type WorkspacePath } from "./schema/index.ts"
import * as TraitLocation from "./Trait/TraitLocation.ts"
import { CurrentTraitsConfig } from "./TraitsConfig/index.ts"

const sorted = (paths: Iterable<WorkspacePath>) => Array.sort(new Set(paths), String.Order)

const covering = (patterns: ReadonlyArray<GlobPatterns.GlobPattern>) => {
  if (!Array.isReadonlyArrayNonEmpty(patterns)) {
    return Function.constFalse
  }
  const matches = GlobPatterns.matcher(patterns)
  return (path: WorkspacePath) => {
    const names = pipe(path, String.split("/"))
    return Array.some(names, (_, index) => matches(pipe(names, Array.take(index + 1), Array.join("/"))))
  }
}

/** Lists sorted workspace paths. Include narrows evaluation targets, whitelist adds trait sources, and exclude applies to both lists. */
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
  const path = yield* Path.Path
  const eligible = (file: WorkspacePath) => !GitFiles.isInternal(file) && !excluded(file)
  const files = sorted(Array.filter(listed, (file) => included(file) && eligible(file)))
  const traitFiles = sorted(
    Array.filter([...listed, ...whitelisted], (path) => TraitLocation.isFile(path) && eligible(path))
  )
  // An included name can point outside the repository or into an excluded directory.
  const candidates = new Set([...files, ...traitFiles])
  const visible = new Set([...listed, ...whitelisted])
  const selected = yield* Effect.filter(
    [...candidates],
    Effect.fnUntraced(function* (file) {
      const absolute = path.join(root, file)
      const target = yield* fs
        .realPath(absolute)
        .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
      // Keep missing files visible so the resolver reports them as unreadable.
      if (target === undefined) return true
      if (target === absolute) return true
      const relative = path.relative(root, target)
      if (path.isAbsolute(relative) || relative === ".." || String.startsWith(relative, `..${path.sep}`)) return false
      const canonical = pipe(relative, String.split(path.sep), Array.join("/"))
      return eligible(canonical) && visible.has(canonical)
    }),
    { concurrency: 16 }
  )
  const allowed = new Set(selected)
  return {
    /** Sorted paths of the evaluation targets. */
    files: Array.filter(files, (file) => allowed.has(file)),
    /** Sorted paths of the trait definition files. */
    traitFiles: Array.filter(traitFiles, (file) => allowed.has(file))
  }
}).pipe(Effect.withSpan("WorkspaceFiles.list"))

/** What list found, kept for the layers built together with this one, so that they read the same listing. */
export class WorkspaceFiles extends Context.Service<WorkspaceFiles, Effect.Success<typeof list>>()(
  "traits/WorkspaceFiles"
) {}

export const layer = Layer.effect(WorkspaceFiles, list)
