import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as ChildProcess from "effect/process/ChildProcess"
import * as String from "effect/String"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import { GitRoot } from "./GitRoot.ts"

/** Those of the root-relative paths given that .gitignore rules ignore. */
export const ignored = Effect.fnUntraced(function* (paths: ReadonlyArray<string>) {
  if (Array.isReadonlyArrayEmpty(paths)) {
    return Array.empty<string>()
  }
  const { root } = yield* GitRoot
  const { stdout } = yield* ChildProcess.make("git", ["-C", root, "check-ignore", "--", ...paths]).pipe(ProcessUtil.run)
  const found = new Set(String.split(stdout, "\n"))
  return Array.filter(paths, (path) => found.has(path))
})
