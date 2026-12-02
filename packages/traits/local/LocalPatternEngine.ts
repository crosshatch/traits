import { Array, Duration, Effect, Layer, Option, pipe, Record, Ref, Schema as S, String } from "effect"
import type { Digest } from "effect/crypto"
import type { ChildProcessSpawner } from "effect/process"

import type { InputRange } from "../Input/InputRange.ts"
import type { TraitCodePattern } from "../Trait/TraitPattern.ts"
import { PatternEngine, type PatternEngineService, type PatternMatches } from "../TraitRun/PatternEngine.ts"
import { hash } from "../util/hash.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { LocalPaths } from "./LocalPaths.ts"

/** The file extensions grit reads as each of its languages. */
const extensions: Readonly<Record<string, ReadonlyArray<string>>> = {
  js: ["js", "jsx", "ts", "tsx", "mjs", "cjs", "mts", "cts"],
  python: ["py", "pyi"],
  css: ["css"],
  json: ["json"],
  markdown: ["md", "mdx"],
  yaml: ["yml", "yaml"],
  sql: ["sql"],
  html: ["html"],
  go: ["go"],
  rust: ["rs"],
  ruby: ["rb"],
  java: ["java"],
  kotlin: ["kt", "kts"],
  csharp: ["cs"],
  php: ["php"],
  hcl: ["tf", "hcl"],
  toml: ["toml"],
  vue: ["vue"],
  solidity: ["sol"],
  elixir: ["ex", "exs"]
}

/** The language a pattern is written for, named on its first line as in language python, and JavaScript and TypeScript when none is; with the pattern that follows that line. */
const parts = (pattern: TraitCodePattern) => {
  const named = /^\s*language\s+([a-z]+)[^\n]*(?:\n|$)/u.exec(pattern)
  return named === null
    ? { language: "js", body: pattern }
    : { language: named[1] ?? "js", body: pipe(pattern, String.slice(named[0].length)) }
}

/** The language of a file, by its extension; none when grit reads no language from it. */
const languageOf = (file: string) => {
  const extension = pipe(file, String.split("/"), Array.lastNonEmpty, String.split("."), Array.lastNonEmpty)
  return Array.findFirst(Record.toEntries(extensions), ([, known]) => Array.contains(known, extension)).pipe(
    Option.map(([language]) => language)
  )
}

/** One line of what grit apply --jsonl prints: a file's matches, with the code each named pattern matched; something it reports, such as code it could not parse; or that it is done. */
/** A variable of a match: the name it is bound to, and the code it matched, by UTF-8 byte offsets. */
const Variable = S.Struct({ name: S.String, ranges: S.Array(S.Struct({ startByte: S.Int, endByte: S.Int })) })

const Printed = S.fromJsonString(
  S.Union([
    S.Struct({ __typename: S.Literal("Match"), variables: S.Array(Variable) }),
    S.Struct({ __typename: S.Literal("AnalysisLog"), message: S.String }),
    S.Struct({ __typename: S.Literal("AllDone") })
  ])
)

// grit takes time that grows with the square of the patterns in one program, so a few at a time is quickest: with 8, a file of a few thousand characters takes seconds rather than tens of seconds.
const patternsAtOnce = 8

// Each few patterns take at most a few seconds, but some files keep grit busy for minutes.
const timeLimit = Duration.seconds(10)

/** The name a pattern's matches are found under, in the program that finds the patterns of a file at once. */
const nameOf = (index: number) => `traits_pattern_${index}`

/** One GritQL program that finds every one of the patterns, written in one language, each under its own name; any finds each pattern wherever it matches, even where another does too. */
const programOf = (language: string, patterns: ReadonlyArray<TraitCodePattern>) =>
  Array.join(
    [
      ...(language === "js" ? [] : [`language ${language}`]),
      ...Array.map(patterns, (pattern, index) => `pattern ${nameOf(index)}() {\n${parts(pattern).body}\n}`),
      `any { ${Array.join(
        Array.map(patterns, (_, index) => `${nameOf(index)}() as $${nameOf(index)}`),
        ", "
      )} }`
    ],
    "\n"
  )

/** The UTF-16 offsets of a text, which ranges select by, of the UTF-8 byte offsets grit reports. */
const offsetsOf = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  const decoder = new TextDecoder()
  return (byte: number) => decoder.decode(bytes.subarray(0, byte)).length
}

/** Finds the patterns of traits with the grit command, run from the workspace root for each file, a few of the patterns in the file's language at a time, with the file's text on its standard input. What it finds in a text is remembered by the text, so a file seen again, or another with the same text, is not run again. A pattern still matches nothing in a file of another language, but where it cannot be checked its trait is asked about the whole of a file in its language: everywhere when grit cannot be run, which a warning says once; everywhere when the pattern does not compile, which is found out by trying it alone and which a warning says once; and in a file grit cannot parse or does not finish in time. */
export const make = Effect.fnUntraced(function* (options: { readonly command: string; readonly cwd: string }) {
  const services = yield* Effect.context<ChildProcessSpawner.ChildProcessSpawner | Digest.Digest>()
  const grit = (args: ReadonlyArray<string>, input?: string) =>
    runProcess({ command: options.command, args, cwd: options.cwd, ...(input === undefined ? {} : { input }) })
  const runs = yield* grit(["--version"]).pipe(
    Effect.map(({ exitCode }) => exitCode === 0),
    Effect.orElseSucceed(() => false),
    Effect.tap((ok) =>
      ok
        ? Effect.void
        : Effect.logWarning(
            `GritQL patterns are not checked, since ${options.command} could not be run, so traits with a pattern are asked about every segment of a file in its language. Install it with npm install --global @getgrit/cli.`
          )
    ),
    Effect.provide(services),
    Effect.cached
  )
  const broken = yield* Ref.make<ReadonlySet<TraitCodePattern>>(new Set())
  const compiled = yield* Ref.make<ReadonlySet<TraitCodePattern>>(new Set())
  /** Sets patterns aside as ones that cannot be checked, and says so once for each. */
  const setAside = (patterns: ReadonlyArray<TraitCodePattern>, why: string) =>
    Effect.forEach(
      patterns,
      (pattern) =>
        Effect.logWarning(
          `A trait's GritQL pattern ${why}, so the trait is asked about every segment of a file in its language:\n${pattern}`
        ),
      { concurrency: 1, discard: true }
    ).pipe(Effect.andThen(Ref.update(broken, (set) => new Set([...set, ...patterns]))))
  // Kept for as long as the engine is, which for a run is the run, and added to as files are checked.
  const found = new Map<string, PatternMatches>()

  /** Where each of the patterns matches in the text, or none when grit could not run the program they make. Where grit cannot parse the text, or does not finish in time, what it finds cannot be trusted, so no pattern counts as checked there. */
  const apply = Effect.fnUntraced(
    function* (file: string, text: string, language: string, patterns: ReadonlyArray<TraitCodePattern>) {
      const ran = yield* grit(
        ["apply", programOf(language, patterns), file, "--stdin", "--dry-run", "--jsonl"],
        text
      ).pipe(Effect.provide(services), Effect.timeoutOption(timeLimit))
      if (Option.isNone(ran)) {
        return Option.some<PatternMatches>(new Map())
      }
      const { exitCode, stdout } = ran.value
      const printed: ReadonlyArray<typeof Printed.Type> = pipe(
        stdout,
        String.split("\n"),
        Array.map((line) => S.decodeOption(Printed)(line)),
        Array.getSomes
      )
      if (exitCode !== 0 || Option.isNone(Array.findFirst(printed, (line) => line.__typename === "AllDone"))) {
        return Option.none<PatternMatches>()
      }
      const unparsed = Array.findFirst(
        printed,
        (line) =>
          line.__typename === "AnalysisLog" && pipe(line.message, String.startsWith("Error parsing source code"))
      )
      if (Option.isSome(unparsed)) {
        return Option.some<PatternMatches>(new Map())
      }
      const offset = offsetsOf(text)
      const variables = Array.flatMap(printed, (line) => (line.__typename === "Match" ? line.variables : []))
      return Option.some<PatternMatches>(
        new Map(
          Array.map(patterns, (pattern, index): [TraitCodePattern, ReadonlyArray<InputRange>] => [
            pattern,
            pipe(
              variables,
              Array.filter(({ name }) => name === `$${nameOf(index)}`),
              Array.flatMap(({ ranges }) => ranges),
              Array.map(({ endByte, startByte }) => ({ start: offset(startByte), end: offset(endByte) }))
            )
          ])
        )
      )
    },
    Effect.orElseSucceed(Option.none<PatternMatches>)
  )

  /** Where the patterns written in the file's language match in its text. When they cannot be found together, each is tried alone, and those that then fail too are set aside as broken and the rest found again. */
  const findIn = Effect.fnUntraced(function* (
    file: string,
    text: string,
    language: string,
    patterns: Array.NonEmptyReadonlyArray<TraitCodePattern>
  ) {
    const together = yield* apply(file, text, language, patterns)
    if (Option.isSome(together)) {
      return together.value
    }
    // Each pattern is tried alone once in a run, since what compiles once always does.
    const known = yield* Ref.get(compiled)
    const failing = yield* Effect.filter(
      Array.filter(patterns, (pattern) => !known.has(pattern)),
      (pattern) => Effect.map(apply(file, "", language, [pattern]), Option.isNone),
      { concurrency: 1 }
    )
    yield* Ref.update(compiled, (set) => new Set([...set, ...Array.difference(patterns, failing)]))
    yield* setAside(failing, "does not compile")
    const rest = Array.difference(patterns, failing)
    if (Array.isReadonlyArrayEmpty(failing) || !Array.isReadonlyArrayNonEmpty(rest)) {
      // grit failed on this text for another reason than a pattern, so its patterns go unchecked here.
      return new Map<TraitCodePattern, ReadonlyArray<InputRange>>()
    }
    const found = yield* apply(file, text, language, rest)
    return Option.getOrElse(found, () => new Map())
  })

  return PatternEngine.of({
    find: Effect.fn("LocalPatternEngine.find")(function* ({ file, patterns, text }) {
      const set = yield* Ref.get(broken)
      // A pattern for a language grit does not know would match nothing anywhere, which is more likely a mistake.
      yield* setAside(
        Array.filter(patterns, (pattern) => !Record.has(extensions, parts(pattern).language) && !set.has(pattern)),
        "names a language GritQL does not know"
      )
      const checkable = Array.filter(patterns, (pattern) => Record.has(extensions, parts(pattern).language))
      const language = Option.getOrUndefined(languageOf(file))
      // A pattern for another language than the file's cannot match in it, which needs no engine to tell.
      const nothing: PatternMatches = new Map(
        pipe(
          checkable,
          Array.filter((pattern) => parts(pattern).language !== language),
          Array.map((pattern) => [pattern, []])
        )
      )
      const here = Array.filter(checkable, (pattern) => parts(pattern).language === language && !set.has(pattern))
      if (language === undefined || !Array.isReadonlyArrayNonEmpty(here) || !(yield* runs)) {
        return nothing
      }
      const chunks = yield* Effect.forEach(
        Array.chunksOf(here, patternsAtOnce),
        Effect.fnUntraced(function* (chunk) {
          const key = yield* hash({ language, patterns: chunk, text }).pipe(Effect.provide(services))
          const matches = found.get(key) ?? (yield* findIn(file, text, language, chunk))
          found.set(key, matches)
          return matches
        }),
        { concurrency: 1 }
      )
      return new Map([...nothing, ...Array.flatMap(chunks, (matches) => [...matches])])
    })
  } satisfies PatternEngineService)
})

/** Finds traits' GritQL patterns with grit, installed where the workspace can run it, from the workspace root. */
export const layer = Layer.effect(
  PatternEngine,
  Effect.gen(function* () {
    const paths = yield* LocalPaths
    return yield* make({ command: "grit", cwd: paths.root })
  })
)
