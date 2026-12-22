import { Array, Context, Effect, FileSystem, Layer, Path, pipe, String } from "effect"

import * as GitFiles from "./Git/GitFiles.ts"
import { GitRoot } from "./Git/GitRoot.ts"
import { GlobPatterns, type WorkspacePath } from "./schema/index.ts"
import { CurrentTraitsConfig } from "./TraitsConfig/index.ts"

/** Lists the workspace once, for any number of selections from it. */
export const make = Effect.gen(function* () {
  const { exclude, gitignore } = yield* CurrentTraitsConfig
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const listed = yield* GitFiles.list({ gitignore })
  const excluded = GlobPatterns.covering(exclude)
  const eligible = (file: WorkspacePath) => !GitFiles.isInternal(file) && !excluded(file)
  return {
    /** The sorted paths that pass the filter, among those Git lists and the extra ones given. Leaves out what exclude or Git internals cover, and links that lead anywhere but to another such path. */
    select: Effect.fn("WorkspaceFiles.select")(function* ({
      filter,
      extra = []
    }: {
      readonly filter: (file: WorkspacePath) => boolean
      readonly extra?: ReadonlyArray<WorkspacePath>
    }) {
      const visible = new Set([...listed, ...extra])
      const candidates = Array.sort(
        Array.filter(visible, (file) => filter(file) && eligible(file)),
        String.Order
      )
      return yield* Effect.filter(
        candidates,
        Effect.fnUntraced(function* (file) {
          const absolute = path.join(root, file)
          const target = yield* fs
            .realPath(absolute)
            .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
          // Keep missing files visible so the resolver reports them as unreadable.
          if (target === undefined) return true
          if (target === absolute) return true
          const relative = path.relative(root, target)
          if (path.isAbsolute(relative) || relative === ".." || String.startsWith(relative, `..${path.sep}`))
            return false
          const canonical = pipe(relative, String.split(path.sep), Array.join("/"))
          return eligible(canonical) && visible.has(canonical)
        }),
        { concurrency: 16 }
      )
    })
  }
}).pipe(Effect.withSpan("WorkspaceFiles.make"))

/** One listing, kept for the layers built together with this one, so that they select from the same listing. */
export class WorkspaceFiles extends Context.Service<WorkspaceFiles, Effect.Success<typeof make>>()(
  "traits/WorkspaceFiles"
) {}

export const layer = Layer.effect(WorkspaceFiles, make)
