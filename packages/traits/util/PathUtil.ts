import * as Array from "effect/Array"
import { flow, pipe } from "effect/Function"
import type * as Path from "effect/Path"
import * as String from "effect/String"

/** A path written with slashes, whatever separator the platform uses. */
export const slashed = (path: Path.Path) => flow(String.split(path.sep), Array.join("/"))

/** The path from one location to another, written with slashes. The location itself is the empty string. */
export const relative = (path: Path.Path) => (paths: { readonly from: string; readonly to: string }) =>
  pipe(path.relative(paths.from, paths.to), slashed(path))
