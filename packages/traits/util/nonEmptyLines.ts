import { Array, flow, String } from "effect"

/** The non-empty lines of a string. */
export const nonEmptyLines = flow(String.linesIterator, Array.fromIterable, Array.filter(String.isNonEmpty))
