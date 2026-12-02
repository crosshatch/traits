import { Array, Context, Effect, Option, pipe, Record, Schema as S, String } from "effect"
import { KeyValueStore } from "effect/persistence"

import { examplesOf, readsFile, type TraitGritQL } from "../Trait/TraitGritQL.ts"
import { matchesFile } from "../Trait/TraitMatch.ts"
import type { ResolvedTrait } from "../TraitSelection/ResolvedTrait.ts"
import type { TraitReference } from "../TraitSelection/TraitReference.ts"
import { hash } from "../util/hash.ts"

/** A trait's GritQL check could not be made: the engine is not installed or failed, the pattern is not valid GritQL, or it does not pass its examples. */
export class GritQLError extends S.TaggedError<GritQLError>()("GritQLError", {
  /** What went wrong, as a sentence. */
  reason: S.String.annotateKey({ description: "What went wrong, as a sentence." })
}) {
  override get message() {
    return this.reason
  }
}

/** One match of a pattern in a file: the lines it spans, counted from 1, and the replacement the pattern rewrites it to, when it rewrites. */
export type Found = typeof Found.Type
export const Found = S.Struct({
  /** The lines the match spans. */
  lines: S.Struct({ start: S.Int, end: S.Int }).annotateKey({ description: "The lines the match spans." }),
  /** What the pattern rewrites the match to; omitted for a pattern that does not rewrite. */
  fix: S.String.annotateKey({
    description: "What the pattern rewrites the match to; omitted for a pattern that does not rewrite."
  }).pipe(S.optionalKey)
}).annotate({ description: "One match of a pattern in a file." })

/** A file to check, by a name that tells the engine its language, such as one ending .tsx, and its text. */
export interface GritQLFile {
  readonly path: string
  readonly text: string
}

/** What finds the matches of a GritQL pattern in files: for each file, in the order given, every match. */
export interface GritQLEngineService {
  readonly find: (
    pattern: TraitGritQL,
    files: Array.NonEmptyReadonlyArray<GritQLFile>
  ) => Effect.Effect<ReadonlyArray<ReadonlyArray<Found>>, GritQLError>
}

/** Finds the matches of traits' GritQL checks. Hosts supply the engine; without one, every trait with a check is left not assessed, never taken to hold. */
export const GritQLEngine = Context.Reference<GritQLEngineService>("traits/TraitRun/GritQLEngine", {
  defaultValue: () => ({
    find: () => Effect.fail(GritQLError.make({ reason: "No GritQL engine is available." }))
  })
})

/** What a pattern matched in a file before, by a digest of the pattern, the file's extension, and its text, so the engine is not run again on what it has already checked. Hosts supply where it is kept; by default nothing is kept between runs. */
export const FoundCache = Context.Reference<{
  readonly recall: (key: string) => Effect.Effect<Option.Option<ReadonlyArray<Found>>>
  readonly remember: (key: string, found: ReadonlyArray<Found>) => Effect.Effect<void>
}>("traits/TraitRun/FoundCache", {
  defaultValue: () => ({ recall: () => Effect.succeedNone, remember: () => Effect.void })
})

/** The cache in use, with what this run finds also held in memory, so that a file the engine checked ahead of the run is recalled even where nothing is kept between runs. */
export const remembering = Effect.gen(function* () {
  const kept = yield* FoundCache
  const memory = new Map<string, ReadonlyArray<Found>>()
  return FoundCache.of({
    recall: (key) =>
      Option.match(Option.fromNullishOr(memory.get(key)), {
        onNone: () => kept.recall(key),
        onSome: (found) => Effect.succeedSome(found)
      }),
    remember: (key, found) =>
      Effect.andThen(
        Effect.sync(() => memory.set(key, found)),
        kept.remember(key, found)
      )
  })
})

/** A cache that keeps what patterns matched in a key-value store, as JSON under each key. What cannot be read or written is checked again. */
export const foundCacheOf = Effect.gen(function* () {
  const keyValueStore = yield* KeyValueStore.KeyValueStore
  const store = KeyValueStore.toSchemaStore(keyValueStore, S.Array(Found))
  return FoundCache.of({
    recall: (key) => store.get(key).pipe(Effect.orElseSucceed(Option.none)),
    remember: (key, found) => store.set(key, found).pipe(Effect.ignore)
  })
})

// Raised with a change to how matches are found or recorded, so that what was found before it is found again.
const version = 1

const extensionOf = (path: string) =>
  pipe(
    path,
    String.match(/\.[^./]+$/u),
    Option.map(([extension]) => extension),
    Option.getOrElse(() => "")
  )

/** Finds a pattern's matches in files, for each file in the order given. What it matched before in the same text, in this run or in an earlier one, is recalled rather than found again; the rest are handed to the engine together. */
const findAll = Effect.fnUntraced(function* (pattern: TraitGritQL, files: ReadonlyArray<GritQLFile>) {
  const cache = yield* FoundCache
  const keyed = yield* Effect.forEach(
    files,
    (file) =>
      Effect.map(hash({ version, pattern, extension: extensionOf(file.path), text: file.text }), (key) => ({
        file,
        key
      })),
    { concurrency: 1 }
  )
  const recalled = yield* Effect.forEach(keyed, ({ key }) => cache.recall(key), { concurrency: "unbounded" })
  const unknown = Array.filter(keyed, (_, index) => Option.isNone(recalled[index] ?? Option.none()))
  const matches = Array.isReadonlyArrayNonEmpty(unknown)
    ? yield* GritQLEngine.use((engine) =>
        engine.find(
          pattern,
          Array.map(unknown, ({ file }) => file)
        )
      )
    : []
  const found = Record.fromEntries(Array.map(unknown, ({ key }, index) => [key, matches[index] ?? []] as const))
  yield* Effect.forEach(Record.toEntries(found), ([key, matched]) => cache.remember(key, matched), {
    concurrency: "unbounded",
    discard: true
  })
  return Array.map(keyed, ({ key }, index) =>
    pipe(
      recalled[index] ?? Option.none(),
      Option.getOrElse(() => found[key] ?? [])
    )
  )
})

const ordinal = (index: number) => {
  const n = index + 1
  return `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`
}

/** Why a trait's check is not to be trusted, or none when it matches every example of a violation in the trait's body and none of compliant code. A check with no example of a violation is not trusted, since nothing shows it finds anything. */
export const whyUntrusted = Effect.fnUntraced(
  function* (pattern: TraitGritQL, body: string | undefined) {
    const examples = examplesOf(body ?? "")
    if (!Array.some(examples, ({ violation }) => violation)) {
      return Option.some("its body shows no example of a violation, as a code block such as ```ts violation.")
    }
    const found = yield* findAll(
      pattern,
      Array.map(examples, ({ code, extension }, index) => ({ path: `example-${index + 1}.${extension}`, text: code }))
    )
    const wrong = Array.flatMap(examples, ({ violation }, index) => {
      const matched = Array.isReadonlyArrayNonEmpty(found[index] ?? [])
      return matched === violation
        ? []
        : [
            `the ${ordinal(index)} example, of ${violation ? "a violation, is not matched" : "compliant code, is matched"}`
          ]
    })
    return Array.isReadonlyArrayNonEmpty(wrong)
      ? Option.some(`its check does not pass its examples: ${Array.join(wrong, "; ")}.`)
      : Option.none()
  },
  Effect.catchTag("GritQLError", (error) => Effect.succeedSome(error.message))
)

/** A trait checked by its GritQL pattern, with where it stands among the traits being run and, when its pattern is not to be trusted, why. */
export interface PatternCandidate {
  readonly position: number
  readonly reference: TraitReference
  readonly pattern: TraitGritQL
  /** Whether the pattern checks the file at this path, relative to the workspace root: the trait's match patterns take it in, and it is in the language the pattern is written for. */
  readonly checksFile: (path: string) => boolean
  readonly untrusted: Option.Option<string>
}

/** The traits that have a GritQL check, each with whether its examples show it can be trusted. */
export const candidatesOf = Effect.fnUntraced(function* (traits: ReadonlyArray<ResolvedTrait>) {
  const candidates = yield* Effect.forEach(
    traits,
    Effect.fnUntraced(function* ({ reference, trait }, position) {
      if (trait.check === undefined) {
        return []
      }
      const reads = readsFile(trait.check)
      const matches = trait.match === undefined ? () => true : matchesFile(trait.match)
      const candidate: PatternCandidate = {
        position,
        reference,
        pattern: trait.check,
        checksFile: (path) => reads(path) && matches(path),
        untrusted: yield* whyUntrusted(trait.check, trait.body)
      }
      return [candidate]
    }),
    { concurrency: 1 }
  )
  return Array.flatten(candidates)
})

/** Has the engine check many files at once against trusted candidates' patterns, so that checking each file on its own then recalls what was found. A pattern the engine cannot check is left for the check of each file to report. */
export const findAhead = Effect.fnUntraced(function* (
  candidates: ReadonlyArray<PatternCandidate>,
  files: ReadonlyArray<GritQLFile>
) {
  yield* Effect.forEach(
    candidates,
    (candidate) =>
      findAll(
        candidate.pattern,
        Array.filter(files, ({ path }) => candidate.checksFile(path))
      ).pipe(Effect.ignore),
    { concurrency: 1, discard: true }
  )
})

/** Every match of a trait's GritQL check in a file. A check that is not to be trusted, or that the engine cannot run, fails rather than finding nothing, so that its trait is never taken to hold for want of a check. */
export const findIn = Effect.fnUntraced(function* (candidate: PatternCandidate, file: GritQLFile) {
  if (Option.isSome(candidate.untrusted)) {
    return yield* GritQLError.make({ reason: `The trait's GritQL check is not trusted: ${candidate.untrusted.value}` })
  }
  const [found = []] = yield* findAll(candidate.pattern, [file])
  return found
})
