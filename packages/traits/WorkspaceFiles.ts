import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as String from "effect/String"

import * as Database from "./Database/index.ts"
import { GitFiles, GitRoot } from "./Git/index.ts"
import { GlobPatterns, type WorkspacePath } from "./schema/index.ts"
import { CurrentTraitsConfig } from "./TraitsConfig/index.ts"
import * as PathUtil from "./util/PathUtil.ts"

/** The sorted paths that pass the filter, among those Git lists. Leaves out .env files, the Traits database and Git internals, and links that lead anywhere but to another file Git lists that is neither of those nor excluded. */
export const select = Effect.fn("WorkspaceFiles.select")(function* (filter: (file: WorkspacePath) => boolean) {
  const { exclude } = yield* CurrentTraitsConfig
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const listed = yield* GitFiles.CurrentListing.useSync((listing) => listing.files)
  const excluded = GlobPatterns.covering(exclude)
  const eligible = (file: WorkspacePath) =>
    path.basename(file) !== ".env" && !Database.isFile(file) && !GitFiles.isInternal(file)
  const visible = new Set(listed)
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
      const canonical = pipe(relative, PathUtil.slashed(path))
      return eligible(canonical) && !excluded(canonical) && visible.has(canonical)
    }),
    { concurrency: 16 }
  )
})
