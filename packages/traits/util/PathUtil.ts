import { Array, type Path, pipe, String } from "effect"

/** A path written with slashes, whatever separator the platform uses. */
export const slashed = (path: Path.Path) => (file: string) => pipe(file, String.split(path.sep), Array.join("/"))

/** The path from one location to another, written with slashes. The location itself is the empty string. */
export const relative =
  (path: Path.Path) =>
  ({ from, to }: { readonly from: string; readonly to: string }) =>
    pipe(path.relative(from, to), slashed(path))
