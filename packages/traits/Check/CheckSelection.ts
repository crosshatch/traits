import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Context from "effect/Context"
import * as Function from "effect/Function"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import { GlobPatterns } from "../schema/index.ts"

/** What one check is narrowed to, within the files and traits the project selects. Nothing given narrows nothing. */
export class CheckSelection extends Context.Reference<{
  /** Workspace-relative globs or paths of the files to check. A directory selects everything under it. */
  readonly files?: ReadonlyArray<GlobPatterns.GlobPattern> | undefined
  /** Workspace-relative globs or paths of the trait files to check against. A directory selects everything under it. */
  readonly traits?: ReadonlyArray<GlobPatterns.GlobPattern> | undefined
}>("traits/Check/CheckSelection", { defaultValue: () => ({}) }) {}

/** A pattern meant to select traits selects none, which is more likely a mistake than a wish to check nothing. */
export class UnmatchedTraitSelectionError extends S.TaggedError<
  UnmatchedTraitSelectionError,
  { readonly brand: unique symbol }
>()("UnmatchedTraitSelectionError", {
  patterns: S.NonEmptyArray(GlobPatterns.GlobPattern)
}) {
  override get message() {
    return `No trait file matches ${Array.join(this.patterns, ", ")}. Run traits list traits to see the trait files.`
  }

  override get [CliError.userMessage]() {
    return this.message
  }

  override readonly [Runtime.errorExitCode] = 3
}

/** Whether a path is selected: by a pattern that matches it or a directory above it, or by naming it outright, as a path with glob characters in it has to be. */
export const selects = (patterns: ReadonlyArray<GlobPatterns.GlobPattern> | undefined) => {
  if (patterns === undefined) {
    return Function.constTrue
  }
  const literal = new Set<string>(patterns)
  const covers = GlobPatterns.covering(patterns)
  return (path: string) => literal.has(path) || covers(path)
}

/** The patterns that select none of the paths. */
export const unmatched = (patterns: ReadonlyArray<GlobPatterns.GlobPattern>, paths: ReadonlyArray<string>) =>
  Array.filter(patterns, (pattern) => !Array.some(paths, selects([pattern])))
