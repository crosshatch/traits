import { Array, Effect, pipe, Predicate, Record, Result, Schema as S, String } from "effect"

import * as Trait from "../Trait.ts"
import { TraitSubject } from "../Trait/TraitSubject.ts"
import * as Frontmatter from "./Frontmatter.ts"

export type Outcome =
  | { readonly _tag: "Current" }
  | { readonly _tag: "Migrated"; readonly text: string; readonly mergedApplicability: boolean }
  | { readonly _tag: "Skipped"; readonly reason: string }

const current: Outcome = { _tag: "Current" }
const skipped = (reason: string): Outcome => ({ _tag: "Skipped", reason })

const migratedFields = ["name", "subject", "requirement", "applicability", "purpose"]

const collapse = (text: string) => pipe(text, String.trim, String.replaceAll(/\s*\n\s*/g, " "))

/**
 * Migrates a pre-subject/assertion trait file: `requirement` becomes `assertion`, `applicability` is
 * appended to `subject`, and the Markdown body is untouched. Files that already parse are current, and
 * anything the mapping cannot represent faithfully is skipped rather than guessed at.
 */
export const migrate = Effect.fn("Migration.migrate")(function* (text: string, path: string) {
  const existing = yield* Effect.result(Trait.parse(text, path))
  if (Result.isSuccess(existing)) return current
  const parsed = yield* pipe({ text, path }, Frontmatter.parse(S.Record(S.String, S.Unknown)), Effect.result)
  if (Result.isFailure(parsed)) return skipped(`Not a readable document: ${parsed.failure.message}`)
  const { frontmatter, body } = parsed.success
  if (!("requirement" in frontmatter) && !("applicability" in frontmatter)) {
    return skipped("Does not use a known older format; it may be newer than this version or hand-edited.")
  }
  const unsupported = Array.filter(Record.keys(frontmatter), (key) => !Array.contains(migratedFields, key))
  if (Array.isArrayNonEmpty(unsupported)) {
    return skipped(`Has fields with no automatic mapping: ${Array.join(unsupported, ", ")}.`)
  }
  const { subject, applicability } = frontmatter
  if (
    (subject !== undefined && typeof subject !== "string") ||
    (applicability !== undefined && typeof applicability !== "string")
  ) {
    return skipped("subject and applicability must be text to be merged.")
  }
  const merged = pipe(
    [subject, applicability],
    Array.filter(Predicate.isString),
    Array.map(collapse),
    Array.filter(String.isNonEmpty),
    Array.join(" ")
  )
  if (applicability !== undefined && Result.isFailure(S.decodeResult(TraitSubject)(merged))) {
    return skipped(
      "The subject merged with applicability is too long (limit 500 characters). Shorten it by hand, rewriting applicability into a concise subject and moving supporting detail into the body, then rerun."
    )
  }
  const entries = Array.flatMap(Record.toEntries(frontmatter), ([key, value]): Array<[string, unknown]> =>
    key === "requirement"
      ? [["assertion", value]]
      : key === "subject" || (key === "applicability" && subject === undefined)
        ? [["subject", merged]]
        : key === "applicability"
          ? []
          : [[key, value]]
  )
  const next = Frontmatter.serialize({ frontmatter: Record.fromEntries(entries), body })
  const check = yield* Effect.result(Trait.parse(next, path))
  return Result.isFailure(check)
    ? skipped(`The mapped file would not be valid: ${check.failure.message}`)
    : ({ _tag: "Migrated", text: next, mergedApplicability: applicability !== undefined } satisfies Outcome)
})
