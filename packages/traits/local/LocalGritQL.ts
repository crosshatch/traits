import { Array, Effect, FileSystem, Layer, Option, Path, pipe, Schema as S, String } from "effect"
import { KeyValueStore } from "effect/persistence"

import * as GritQL from "../TraitRun/GritQL.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { LocalPaths } from "./LocalPaths.ts"

// Enough of what a failed engine printed to say why, without flooding the report.
const reasonLength = 2_000

const Range = S.Struct({
  start: S.Struct({ line: S.Int }),
  end: S.Struct({ line: S.Int })
})

/** The lines of grit apply --dry-run --jsonl that matter: a file's matches, a file's matches with what the pattern rewrites them to, and what the engine logs, which at a level below 300 is about the pattern rather than a file. */
const Printed = S.fromJsonString(
  S.Union([
    S.Struct({ __typename: S.Literal("Match"), sourceFile: S.String, ranges: S.Array(Range) }),
    S.Struct({
      __typename: S.Literal("Rewrite"),
      original: S.Struct({ sourceFile: S.String, ranges: S.Array(Range) }),
      rewritten: S.Struct({
        content: S.String,
        byteRanges: S.NullOr(S.Array(S.Struct({ start: S.Int, end: S.Int })))
      })
    }),
    S.Struct({ __typename: S.Literal("AnalysisLog"), level: S.Int, message: S.String })
  ])
)

/** The matches of a printed match or rewrite. A rewrite's replacements follow its matches in order, so each match's fix is the replacement at its position; a match the engine reports with no range covers the whole file. */
const foundOf = (printed: typeof Printed.Type): ReadonlyArray<GritQL.Found> => {
  if (printed.__typename === "AnalysisLog") {
    return []
  }
  const ranges = printed.__typename === "Match" ? printed.ranges : printed.original.ranges
  const replaced =
    printed.__typename === "Rewrite" && printed.rewritten.byteRanges !== null
      ? Array.map(printed.rewritten.byteRanges, ({ end, start }) =>
          new TextDecoder().decode(new TextEncoder().encode(printed.rewritten.content).slice(start, end))
        )
      : []
  return Array.isReadonlyArrayNonEmpty(ranges)
    ? Array.map(ranges, (range, index) => {
        const fix = replaced[index]
        return { lines: { start: range.start.line, end: range.end.line }, ...(fix === undefined ? {} : { fix }) }
      })
    : [{ lines: { start: 1, end: 1 } }]
}

/** Finds a pattern's matches with the grit command, which must be on the PATH: each batch of files is written to a temporary directory, named by its position and its own extension so the engine reads it as its language, and grit apply --dry-run checks them all at once without changing anything. A pattern grit cannot compile, and grit not running, fail with what it printed. */
export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const services = yield* Effect.context<Effect.Services<ReturnType<typeof runProcess>>>()
  const fail = (reason: string) =>
    GritQL.GritQLError.make({
      reason: `The GritQL engine could not be run: ${pipe(reason, String.slice(0, reasonLength))}`
    })
  return {
    find: (pattern, files) =>
      Effect.gen(function* () {
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: "traits-gritql-" })
        const names = Array.map(files, (file, index) => `${index}${path.extname(file.path)}`)
        yield* fs.writeFileString(path.join(directory, "check.grit"), pattern)
        yield* Effect.forEach(
          Array.zip(names, files),
          ([name, file]) => fs.writeFileString(path.join(directory, name), file.text),
          { concurrency: 16, discard: true }
        )
        const { exitCode, stderr, stdout } = yield* runProcess({
          command: "grit",
          args: ["apply", "--dry-run", "--jsonl", "check.grit", ...names],
          cwd: directory
        })
        if (exitCode !== 0) {
          return yield* fail(`grit exited with ${exitCode}: ${String.trim(stderr) || String.trim(stdout)}`)
        }
        const printed = Array.getSomes(Array.map(String.split(stdout, "\n"), (line) => S.decodeOption(Printed)(line)))
        // A log at a level of 300 or more is about one file, such as text the engine could not fully parse; below that it is about the pattern.
        const problems = Array.flatMap(printed, (line) =>
          line.__typename === "AnalysisLog" && line.level < 300 ? [line.message] : []
        )
        if (Array.isReadonlyArrayNonEmpty(problems)) {
          return yield* fail(Array.join(problems, " "))
        }
        const bySource = Array.flatMap(printed, (line) =>
          line.__typename === "AnalysisLog"
            ? []
            : [[line.__typename === "Match" ? line.sourceFile : line.original.sourceFile, foundOf(line)] as const]
        )
        return Array.map(names, (name) =>
          pipe(
            Array.findFirst(bySource, ([source]) => path.normalize(source) === name),
            Option.match({ onNone: () => [], onSome: ([, found]) => found })
          )
        )
      }).pipe(
        Effect.scoped,
        Effect.provideContext(services),
        Effect.catchTags({ PlatformError: (error) => fail(error.message) })
      )
  } satisfies GritQL.GritQLEngineService
})

/** Checks traits' GritQL patterns with the grit command. */
export const layer = Layer.effect(GritQL.GritQLEngine, make)

/** Remembers what patterns matched as files under traits/.cache/gritql, by a digest of the pattern and the file's text, so the engine only checks what has changed. The cache ignores itself in Git, as the model's answers there do. What cannot be kept is checked again next time. */
export const layerFoundCache = Layer.effect(
  GritQL.FoundCache,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const paths = yield* LocalPaths
    const directory = path.join(paths.cache, "gritql")
    yield* fs.makeDirectory(directory, { recursive: true })
    const ignore = path.join(paths.cache, ".gitignore")
    if (!(yield* fs.exists(ignore))) {
      yield* fs.writeFileString(ignore, "*\n")
    }
    return yield* GritQL.foundCacheOf.pipe(Effect.provide(KeyValueStore.layerFileSystem(directory)))
  }).pipe(
    Effect.tapError((error) => Effect.logWarning(`What GritQL checks find cannot be kept: ${error.message}`)),
    Effect.orElseSucceed(() => GritQL.FoundCache.of({ recall: () => Effect.succeedNone, remember: () => Effect.void }))
  )
)
