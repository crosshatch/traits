import { Array, Effect, FileSystem, Path, pipe, String } from "effect"

import { GitFiles, GitRoot } from "./Git/index.ts"
import { GlobPatterns, type WorkspacePath } from "./schema/index.ts"
import { CurrentTraitsConfig } from "./TraitsConfig/index.ts"

/** The sorted paths that pass the filter, among those Git lists and the extra ones given. Leaves out .env files, Git internals and excluded paths, and links that lead anywhere but to another such path. */
export const select = Effect.fn("WorkspaceFiles.select")(function* ({
  filter,
  extra = []
}: {
  readonly filter: (file: WorkspacePath) => boolean
  readonly extra?: ReadonlyArray<WorkspacePath>
}) {
  const { exclude, gitignore } = yield* CurrentTraitsConfig
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const listed = yield* GitFiles.list({ gitignore })
  const excluded = GlobPatterns.covering(exclude)
  const eligible = (file: WorkspacePath) =>
    path.basename(file) !== ".env" && !GitFiles.isInternal(file) && !excluded(file)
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
      if (target === undefined) {
        return true
      }
      if (target === absolute) {
        return true
      }
      const relative = path.relative(root, target)
      if (path.isAbsolute(relative) || relative === ".." || String.startsWith(relative, `..${path.sep}`)) {
        return false
      }
      const canonical = pipe(relative, String.split(path.sep), Array.join("/"))
      return eligible(canonical) && visible.has(canonical)
    }),
    { concurrency: 16 }
  )
})
