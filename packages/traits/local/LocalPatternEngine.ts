import { availableParallelism, loadavg } from "node:os"

import {
  Array,
  Config,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  pipe,
  Record,
  Ref,
  Schema as S,
  Semaphore,
  String
} from "effect"
import type { Digest } from "effect/crypto"
import type { ChildProcessSpawner } from "effect/process"

import type { InputRange } from "../Input/InputRange.ts"
import type { TraitCodePattern } from "../Trait/TraitPattern.ts"
import {
  PatternEngine,
  type PatternEngineService,
  type PatternMatches,
  type PatternSearch
} from "../TraitRun/PatternEngine.ts"
import { extensions, languageOf, partsOf } from "../TraitRun/PatternScreen.ts"
import { hash } from "../util/hash.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { LocalPaths } from "./LocalPaths.ts"

/** A variable of a match: the name it is bound to, and the code it matched, by UTF-8 byte offsets. */
const Variable = S.Struct({ name: S.String, ranges: S.Array(S.Struct({ startByte: S.Int, endByte: S.Int })) })

/** One line of what grit apply --jsonl prints: a file's matches, with the code each named pattern matched; something it reports, such as a file it could not parse; or that it is done, with how many files it read. */
const Printed = S.fromJsonString(
  S.Union([
    S.Struct({ __typename: S.Literal("Match"), sourceFile: S.String, variables: S.Array(Variable) }),
    S.Struct({ __typename: S.Literal("AnalysisLog"), message: S.String, file: S.optional(S.NullOr(S.String)) }),
    S.Struct({ __typename: S.Literal("AllDone"), processed: S.Int })
  ])
)

// grit starts in a fraction of a second, so many files go to each process. Fewer would leave fewer unchecked when one of them keeps grit busy too long.
const filesAtOnce = 100

// By default grit starts a thread for each core, and its idle threads spin: it takes 2.5 times the CPU for the same files. With two threads it finds the same matches on about one core. With one it never finishes.
const env = { GRIT_TELEMETRY_DISABLED: "true", RAYON_NUM_THREADS: "2", TOKIO_WORKER_THREADS: "1" }

// So one process for each core keeps an idle machine busy.
const cores = availableParallelism()

/** How many permits of the cores a process takes when it starts, so that grit runs on the cores the rest of the machine leaves idle, and one process at a time when there are none. The load counts the processes that are running, so they are taken out of it. */
const shareOf = (running: number) => {
  const [load = 0] = loadavg()
  const idle = Math.floor(cores - load + running)
  return Math.ceil(cores / Math.min(cores, Math.max(1, idle)))
}

// A file takes grit a fraction of a second of CPU, but some keep it busy for minutes. CPU time, not time on the clock, so a process on a busy machine is not stopped for waiting its turn.
const cpuLimit = (files: number) => Duration.seconds(10 + files)

// A process that takes no CPU time for this long is stuck.
const stuckAfter = Duration.seconds(60)

// How often the CPU time of a process is read.
const every = Duration.seconds(2)

/** The CPU time of a process, from ps, which prints it as [[days-]hours:]minutes:seconds. */
const cpuTimeOf = (pid: number, cwd: string) =>
  runProcess({ command: "ps", args: ["-o", "time=", "-p", `${pid}`], cwd }).pipe(
    Effect.map(({ stdout }) =>
      pipe(
        String.trim(stdout),
        String.split(/[-:]/),
        Array.map(Number),
        Array.reduce(0, (total, part) => total * 60 + part),
        Duration.seconds
      )
    )
  )

/** A grit process stopped before it finished, and why. */
export class GritStopped extends S.TaggedError<GritStopped>()("GritStopped", { reason: S.String }) {}

/** Fails when the process has used its CPU time, or has used none for a while. */
export const watchCpu = (options: {
  readonly limit: Duration.Duration
  readonly stuckAfter: Duration.Duration
  readonly every: Duration.Duration
  readonly cwd: string
}) =>
  Effect.fnUntraced(function* (pid: number) {
    let used = Duration.zero
    let still = Duration.zero
    while (true) {
      yield* Effect.sleep(options.every)
      const now = yield* cpuTimeOf(pid, options.cwd).pipe(Effect.orElseSucceed(() => used))
      if (Duration.isGreaterThanOrEqualTo(now, options.limit)) {
        return yield* GritStopped.make({ reason: `it used ${Duration.format(now)} of CPU time` })
      }
      still = Duration.isGreaterThan(now, used) ? Duration.zero : Duration.sum(still, options.every)
      used = now
      if (Duration.isGreaterThanOrEqualTo(still, options.stuckAfter)) {
        return yield* GritStopped.make({ reason: `it used no CPU time for ${Duration.format(still)}` })
      }
    }
  })

const name = "traits_pattern"

/** The GritQL program that finds a pattern, written in one language, under one name. */
const programOf = (language: string, pattern: TraitCodePattern) =>
  Array.join(
    [
      ...(language === "js" ? [] : [`language ${language}`]),
      `pattern ${name}() {\n${partsOf(pattern).body}\n}`,
      `${name}() as $${name}`
    ],
    "\n"
  )

/** The UTF-16 offsets of a text, which ranges select by, of the UTF-8 byte offsets grit reports. */
const offsetsOf = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  const decoder = new TextDecoder()
  return (byte: number) => decoder.decode(bytes.subarray(0, byte)).length
}

/** The grit command itself, rather than the Node.js script that npm installs to start it, which takes a tenth of a second for each run: the program next to the @getgrit/cli package that the grit on the PATH starts, and that grit when there is none. */
export const resolveCommand = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const directories = yield* Config.String("PATH").pipe(
    Config.withDefault(""),
    Config.map((value) => Array.filter(String.split(value, ":"), String.isNonEmpty))
  )
  const found = yield* Effect.forEach(
    directories,
    (directory) =>
      fs.realPath(path.join(directory, "grit")).pipe(
        Effect.map((script) => path.join(path.dirname(script), "node_modules", ".bin_real", "grit")),
        Effect.flatMap((native) =>
          Effect.map(fs.exists(native), (exists) => (exists ? Option.some(native) : Option.none()))
        ),
        Effect.orElseSucceed(Option.none<string>)
      ),
    { concurrency: 1 }
  )
  return pipe(
    found,
    Array.getSomes,
    Array.head,
    Option.getOrElse(() => "grit")
  )
}).pipe(Effect.orElseSucceed(() => "grit"))

/** Finds the patterns of traits with the grit command, given each pattern with every file that is searched for it, many files to each grit process. The files are written, under names of their own, to a temporary directory that grit reads them from, so it reads the text it is given. What it finds is remembered by the text, so a file seen again, or another with the same text, is not searched again. A pattern still matches nothing in a file of another language, but where it cannot be checked its trait is asked about the whole of a file in its language: everywhere when grit cannot be run, which a warning says once; everywhere when the pattern does not compile, which is found out by trying it alone and which a warning says once; in a file grit cannot parse; and in every file of a process that fails, uses more CPU time than its files should take, or is stuck. grit runs with two threads in each process, as many processes as the machine has idle cores, and one at a time on a busy machine. */
export const make = Effect.fnUntraced(function* (options: { readonly command: string; readonly cwd: string }) {
  const services = yield* Effect.context<
    ChildProcessSpawner.ChildProcessSpawner | Digest.Digest | FileSystem.FileSystem | Path.Path
  >()
  const grit = (args: ReadonlyArray<string>, cwd: string, stdin?: string) =>
    runProcess({ command: options.command, args, cwd, env, ...(stdin === undefined ? {} : { stdin }) })
  // One permit for each core.
  const permits = yield* Semaphore.make(cores)
  let running = 0
  const runs = yield* grit(["--version"], options.cwd).pipe(
    Effect.map(({ exitCode }) => exitCode === 0),
    Effect.orElseSucceed(() => false),
    Effect.tap((ok) =>
      ok
        ? Effect.void
        : Effect.logWarning(
            `GritQL patterns are checked only for the words they need, since ${options.command} could not be run, so traits with a pattern are asked about every segment of a file that holds them. Install it with npm install --global @getgrit/cli.`
          )
    ),
    Effect.provide(services),
    Effect.cached
  )
  const broken = yield* Ref.make<ReadonlySet<TraitCodePattern>>(new Set())
  const compiles = new Map<TraitCodePattern, boolean>()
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
  // Kept for as long as the engine is, which for a run is the run: for each pattern, what it matches in each text searched, by the text's hash, or none where it could not be checked, so that is not tried again.
  const found = new Map<TraitCodePattern, Map<string, Option.Option<ReadonlyArray<InputRange>>>>()

  /** Whether a pattern compiles, tried once with no files. */
  const compilesAlone = Effect.fnUntraced(function* (language: string, pattern: TraitCodePattern) {
    const known = compiles.get(pattern)
    if (known !== undefined) {
      return known
    }
    const extension = pipe(
      Record.get(extensions, language),
      Option.flatMap(Array.head),
      Option.getOrElse(() => "js")
    )
    const tried = yield* grit(
      ["apply", programOf(language, pattern), `empty.${extension}`, "--stdin", "--dry-run", "--jsonl"],
      options.cwd,
      ""
    ).pipe(
      // grit reports a pattern it cannot compile, and still exits with 0, so only one it finishes compiles.
      Effect.map(({ exitCode, stdout }) => exitCode === 0 && pipe(stdout, String.includes(`"__typename":"AllDone"`))),
      Effect.orElseSucceed(() => false),
      Effect.provide(services)
    )
    compiles.set(pattern, tried)
    return tried
  })

  /** Where a pattern matches in each of the files, which are in the directory under these names, by their place in the list; what is missing could not be checked. Where grit cannot parse a file, what it finds there cannot be trusted, so the pattern is not checked there; and where grit fails or does not finish in time, it is not checked in any of the files. */
  const search = Effect.fnUntraced(function* (
    directory: string,
    language: string,
    pattern: TraitCodePattern,
    files: ReadonlyArray<{ readonly name: string; readonly text: string }>
  ) {
    const ran = yield* Effect.suspend(() =>
      Semaphore.withPermits(
        permits,
        shareOf(running)
      )(
        Effect.acquireUseRelease(
          Effect.sync(() => running++),
          () =>
            runProcess({
              command: options.command,
              args: [
                "apply",
                programOf(language, pattern),
                ...Array.map(files, ({ name }) => name),
                "--dry-run",
                "--jsonl"
              ],
              cwd: directory,
              env,
              forceKillAfter: Duration.seconds(5),
              watch: watchCpu({ limit: cpuLimit(files.length), stuckAfter, every, cwd: directory })
            }),
          () => Effect.sync(() => running--)
        )
      )
    ).pipe(Effect.provide(services), Effect.asSome, Effect.orElseSucceed(Option.none))
    if (Option.isNone(ran)) {
      return new Map<string, ReadonlyArray<InputRange>>()
    }
    const { exitCode, stdout } = ran.value
    const printed: ReadonlyArray<typeof Printed.Type> = pipe(
      stdout,
      String.split("\n"),
      Array.map((line) => S.decodeOption(Printed)(line)),
      Array.getSomes
    )
    // grit reads every file it is given, so one it did not read is one it passed over, in which it found nothing.
    const done = Array.findFirst(printed, (line) => line.__typename === "AllDone")
    if (exitCode !== 0 || Option.isNone(done) || done.value.processed !== files.length) {
      if (!(yield* compilesAlone(language, pattern))) {
        yield* setAside([pattern], "does not compile")
      }
      return new Map<string, ReadonlyArray<InputRange>>()
    }
    const unparsed = new Set(
      Array.flatMap(printed, (line) =>
        line.__typename === "AnalysisLog" &&
        pipe(line.message, String.startsWith("Error parsing source code")) &&
        typeof line.file === "string"
          ? [line.file]
          : []
      )
    )
    type Byte = (typeof Variable.Type)["ranges"][number]
    const matched = new Map(
      Array.flatMap(printed, (line): ReadonlyArray<[string, ReadonlyArray<Byte>]> =>
        line.__typename === "Match"
          ? [
              [
                line.sourceFile,
                pipe(
                  line.variables,
                  Array.filter((variable) => variable.name === `$${name}`),
                  Array.flatMap(({ ranges }) => ranges)
                )
              ]
            ]
          : []
      )
    )
    return new Map(
      Array.flatMap(files, (file): ReadonlyArray<[string, ReadonlyArray<InputRange>]> => {
        if (unparsed.has(file.name)) {
          return []
        }
        const offset = offsetsOf(file.text)
        const bytes = matched.get(file.name) ?? []
        return [
          [
            file.name,
            Array.map(bytes, ({ endByte, startByte }) => ({ start: offset(startByte), end: offset(endByte) }))
          ]
        ]
      })
    )
  })

  const engine: PatternEngineService = {
    find: Effect.fn("LocalPatternEngine.find")(function* (searches: ReadonlyArray<PatternSearch>) {
      const set = yield* Ref.get(broken)
      // A pattern for a language grit does not know would match nothing anywhere, which is more likely a mistake.
      yield* setAside(
        pipe(
          searches,
          Array.flatMap(({ patterns }) => patterns),
          Array.dedupe,
          Array.filter((pattern) => !Record.has(extensions, partsOf(pattern).language) && !set.has(pattern))
        ),
        "names a language GritQL does not know"
      )
      const ok = yield* runs
      // Each file is named by its place in the list, keeping its own name after it for its extension, which tells grit its language.
      const named = yield* Effect.forEach(
        searches,
        Effect.fnUntraced(function* (one, index) {
          const key = yield* hash(one.text).pipe(Effect.provide(services))
          const base = pipe(one.file, String.split("/"), Array.lastNonEmpty)
          return { ...one, key, name: `${index}-${base}`, language: languageOf(one.file) }
        }),
        { concurrency: 16 }
      )
      /** What is not yet known, for each pattern that can be checked: the files to search for it. */
      const unusable = yield* Ref.get(broken)
      const pending = pipe(
        named,
        Array.flatMap((one) =>
          Option.match(one.language, {
            onNone: () => [],
            onSome: (language) =>
              ok
                ? pipe(
                    one.patterns,
                    Array.filter(
                      (pattern) =>
                        partsOf(pattern).language === language &&
                        !unusable.has(pattern) &&
                        found.get(pattern)?.has(one.key) !== true
                    ),
                    Array.map((pattern) => ({ pattern, language, file: one }))
                  )
                : []
          })
        ),
        Array.groupBy(({ pattern }) => pattern),
        Record.values
      )
      if (Array.isReadonlyArrayNonEmpty(pending)) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const fs = yield* FileSystem.FileSystem
            const path = yield* Path.Path
            const directory = yield* fs.makeTempDirectoryScoped({ prefix: "traits-patterns-" })
            // The copies are gone once the patterns are found, so Spotlight is kept from indexing them.
            yield* fs.writeFileString(path.join(directory, ".metadata_never_index"), "")
            const written = new Set<string>()
            yield* Effect.forEach(
              Array.flatten(pending),
              ({ file }) => {
                if (written.has(file.name)) {
                  return Effect.void
                }
                written.add(file.name)
                return fs.writeFileString(path.join(directory, file.name), file.text)
              },
              { concurrency: 16, discard: true }
            )
            const batches = Array.flatMap(pending, (pairs) =>
              Array.map(Array.chunksOf(pairs, filesAtOnce), (chunk) => ({
                pattern: chunk[0].pattern,
                language: chunk[0].language,
                files: Array.map(chunk, ({ file }) => file)
              }))
            )
            yield* Effect.forEach(
              batches,
              Effect.fnUntraced(function* ({ files, language, pattern }) {
                const matches = yield* search(directory, language, pattern, files)
                const known = found.get(pattern) ?? new Map<string, Option.Option<ReadonlyArray<InputRange>>>()
                found.set(pattern, known)
                Array.forEach(files, ({ key, name }) => known.set(key, Option.fromUndefinedOr(matches.get(name))))
              }),
              { concurrency: cores, discard: true }
            )
          }).pipe(Effect.provide(services))
        ).pipe(Effect.orElseSucceed(() => undefined))
      }
      const after = yield* Ref.get(broken)
      return Array.map(named, (one): PatternMatches => {
        const known = Array.filter(one.patterns, (pattern) => Record.has(extensions, partsOf(pattern).language))
        return new Map(
          Array.flatMap(known, (pattern): ReadonlyArray<readonly [TraitCodePattern, ReadonlyArray<InputRange>]> => {
            if (Option.isNone(one.language) || partsOf(pattern).language !== one.language.value) {
              return [[pattern, []]]
            }
            const ranges = found.get(pattern)?.get(one.key)
            return after.has(pattern) || ranges === undefined || Option.isNone(ranges) ? [] : [[pattern, ranges.value]]
          })
        )
      })
    })
  }
  return engine
})

/** Finds traits' GritQL patterns with grit, installed where the workspace can run it, from the workspace root. */
export const layer = Layer.effect(
  PatternEngine,
  Effect.gen(function* () {
    const paths = yield* LocalPaths
    const command = yield* resolveCommand
    return yield* make({ command, cwd: paths.root })
  })
)
