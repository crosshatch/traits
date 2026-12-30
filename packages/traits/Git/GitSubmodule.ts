import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { WorkspacePath } from "../schema/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as GitFiles from "./GitFiles.ts"
import { GitRoot } from "./GitRoot.ts"

/** A submodule has no checkout to run Git in. */
export class SubmoduleNotCheckedOutError extends S.TaggedError<
  SubmoduleNotCheckedOutError,
  { readonly brand: unique symbol }
>()("SubmoduleNotCheckedOutError", {
  submodule: WorkspacePath
}) {
  override get message() {
    return `${this.submodule} is not checked out. Run git submodule update --init ${this.submodule}.`
  }
}

/** The submodule a root-relative path is in, or is. */
export const containing = (submodules: ReadonlyArray<string>) => (path: string) =>
  Array.findFirst(submodules, (submodule) => path === submodule || String.startsWith(path, `${submodule}/`))

/** The submodules that hold any of the root-relative paths given, each once. */
export const holding = (paths: ReadonlyArray<string>) =>
  GitFiles.CurrentListing.useSync((listing) =>
    pipe(paths, Array.map(containing(listing.submodules)), Array.getSomes, Array.dedupe)
  )

/** Whether a submodule has a checkout, which one that was never initialized lacks. */
export const checkedOut = Effect.fnUntraced(function* (submodule: string) {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  return yield* fs.exists(path.join(root, submodule, ".git"))
})

/** Runs Git in a submodule's checkout, which has to exist: in an empty directory Git would act on the project instead. */
export const run = Effect.fnUntraced(function* (submodule: WorkspacePath, args: ReadonlyArray<string>) {
  const { root } = yield* GitRoot
  const path = yield* Path.Path
  if (!(yield* checkedOut(submodule))) {
    return yield* SubmoduleNotCheckedOutError.make({ submodule })
  }
  return yield* ChildProcess.make("git", ["-C", path.join(root, submodule), ...args]).pipe(ProcessUtil.run)
})

/** As run, failing unless the command succeeds, and giving what it printed without surrounding space. */
export const checked = (submodule: WorkspacePath, args: ReadonlyArray<string>) =>
  run(submodule, args).pipe(ProcessUtil.checked, Effect.map(String.trim))
