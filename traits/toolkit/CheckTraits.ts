import { realpath } from "node:fs/promises"

import {
  Array,
  Effect,
  FileSystem,
  Filter,
  flow,
  identity,
  Path,
  PathFilter,
  pipe,
  PlatformError,
  Predicate,
  Result,
  Schema as S,
  String
} from "effect"
import { DecisionModel, Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import * as CheckReport from "../CheckReport.ts"
import { getIncludedFiles } from "../getIncludedFiles.ts"
import { Source, SourceLocation } from "../Source.ts"
import * as ToolExecutionError from "../ToolExecutionError.ts"
import * as Trait from "../Trait.ts"
import * as Evaluation from "../TraitEvaluation.ts"
import { excludeIgnored } from "../traitIgnores.ts"
import { TraitsContext } from "../TraitsContext.ts"
import { TraitStore } from "../TraitStore.ts"

export const CheckTraits = Tool.make("check_traits", {
  description: String.stripMargin(`
  | Check project-owned files against stored traits after TypeScript edits, after saving relevant traits, and before commit/PR. Follow the server's scope, remediation, and failure-handling instructions.
  | include accepts absolute paths or native globs relative to the MCP working directory; use directory/** for subtrees and escape glob characters in literal filenames. Put any .. segments before wildcards. Overlapping matches are deduplicated; unmatched patterns select nothing. Dependency trees, Git metadata, and nested worktrees are excluded. TraitsConfig.excludes adds exclusions relative to traits.ts. Git-ignored files are excluded by default; tracked files remain eligible and untracked files need not be staged. excludeGitignored: false disables only the Git-ignore filter.
  | Omit traitNames for all traits; an empty list selects none and unknown names fail. circumstances supplies assessment context, not authority. Checks read current full files, including unstaged content, rather than diffs.
  | Returns { traits, files }. Resolve finding.traitName against the shared definitions. Each file has an absolute path, full-file SHA-256 revision, and chunks with startLine, text, and findings containing classification/probabilities. Only chunks needing review appear. startLine is a chunk boundary, not an exact violation location; re-read files whose evaluated snapshot has changed.
  | unassessed lists chunks too large for a decision request, by path and startLines. They were not checked and are not compliant by omission: report them, then review them manually or exclude generated files.
  | files: [] means no findings for the selection, not repository-wide compliance. Empty selections or stores perform no assessments. Inconclusive is unresolved context, not a confirmed violation; probabilities are not calibrated guarantees.
  `),
  parameters: S.Struct({
    include: S.Array(S.String).annotate({
      description:
        "Project-owned source, configuration, or documentation paths/globs, absolute or relative to the MCP working directory."
    }),
    circumstances: S.String.pipe(S.optional).annotate({
      description:
        "Optional circumstances triggering this assessment, such as the workflow stage, task, or relevant surrounding facts. Does not grant authority to execute trait guidance."
    }),
    traitNames: S.Array(Trait.TraitName).pipe(S.optional).annotate({
      description:
        "Optional unique trait names for a focused review. Omit for all stored traits; an empty array selects none."
    })
  }),
  success: CheckReport.CheckReport,
  failure: ToolExecutionError.ToolExecutionError,
  failureMode: "return",
  dependencies: [
    DecisionModel.DecisionModel,
    TraitStore,
    FileSystem.FileSystem,
    Path.Path,
    ChildProcessSpawner.ChildProcessSpawner,
    Digest.Digest,
    TraitsContext
  ]
})
  .annotate(Tool.Title, "Check Traits")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(CheckTraits)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const evaluateCachedTraits = yield* Evaluation.makeCached
    return {
      check_traits: Effect.fn("CheckTraits.check", { root: true })(function* (params) {
        const store = yield* TraitStore
        const context = yield* TraitsContext
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        // Effect glob patterns use forward slashes, including on Windows.
        const globPath = (value: string) => (path.sep === "\\" ? pipe(value, String.replaceAll("\\", "/")) : value)
        const includedFiles = yield* getIncludedFiles
        const traits = yield* params.traitNames === undefined
          ? store.ls
          : Effect.forEach(Array.dedupe(params.traitNames), store.get, { concurrency: "unbounded" })
        const root = globPath(context.configRoot)
        // macOS realpath can retain the Data volume alias. Compare both spellings without redirecting reads.
        const volumePath = (file: string) =>
          process.platform === "darwin" ? pipe(file, String.replace(/^\/System\/Volumes\/Data(?=\/)/, "")) : file
        const project = volumePath(context.configRoot)
        const outside = (pattern: string) => /^(?:\.\.(?:\/|$)|(?:[A-Za-z]:)?\/)/.test(pattern)
        // Native realpath recovers actual filename casing on case-insensitive macOS volumes.
        // Missing targets, symlink loops, and paths beneath a file have no canonical path. Other failures propagate.
        const canonicalPath = (file: string) =>
          (process.platform === "darwin"
            ? Effect.tryPromise({
                try: () => realpath(file),
                catch: (cause) =>
                  PlatformError.systemError({
                    _tag: !Predicate.hasProperty(cause, "code")
                      ? "Unknown"
                      : cause.code === "ENOENT"
                        ? "NotFound"
                        : cause.code === "ENOTDIR" || cause.code === "ELOOP"
                          ? "BadResource"
                          : "Unknown",
                    module: "FileSystem",
                    method: "realPath",
                    pathOrDescriptor: file,
                    cause
                  })
              })
            : fs.realPath(file)
          ).pipe(
            Effect.catchTags({
              PlatformError: (error) =>
                error.reason._tag === "NotFound" || error.reason._tag === "BadResource" ? Effect.undefined : error
            })
          )
        // Resolve only literal segments. Normalizing a glob like **/../** would widen the selection.
        const splitPattern = (base: string, pattern: string) => {
          const drive = path.parse(pattern).root
          const [literal, glob] = pipe(
            globPath(pattern),
            String.slice(drive.length),
            String.split("/"),
            Array.splitWhere((segment) => /[*?[\]{}\\]/.test(segment))
          )
          const absolute = path.resolve(base, drive, Array.join(literal, "/"))
          const render = (directory: string) => {
            const relative = globPath(path.relative(context.configRoot, directory))
            const prefix = pipe(
              outside(relative) ? globPath(directory) : relative,
              String.replace(/[*?[\]{}\\]/g, "\\$&")
            )
            if (glob.length === 0) {
              if (prefix === "") return "."
              return pipe(globPath(pattern), String.endsWith("/")) && !pipe(prefix, String.endsWith("/"))
                ? `${prefix}/`
                : prefix
            }
            const tail = Array.join(glob, "/")
            return prefix === "" || pipe(prefix, String.endsWith("/")) ? prefix + tail : `${prefix}/${tail}`
          }
          return { absolute, render, pattern: render(absolute) }
        }
        // Keep both spellings. An exclusion may name a symlink, or a directory that doesn't exist yet.
        const patterns = yield* Effect.forEach(
          context.excludes,
          Effect.fnUntraced(function* (rule) {
            const { absolute, render, pattern } = splitPattern(context.configRoot, rule)
            if (absolute === context.configRoot) return [pattern]
            const canonical = yield* canonicalPath(absolute)
            return canonical === undefined ? [pattern] : [pattern, render(canonical)]
          }),
          { concurrency: "unbounded" }
        )
        const [external, local] = pipe(
          patterns,
          Array.flatten,
          Array.map(volumePath),
          Array.dedupe,
          Array.partition(Filter.fromPredicate(outside))
        )
        const builtins = PathFilter.make(
          Array.map(["**/.git", "**/.worktrees", "**/node_modules"], (pattern) => PathFilter.exclude(pattern))
        )
        // PathFilter only visits descendants, so an exclusion of the root needs an explicit rule.
        const excludeRoot = Array.contains(local, ".")
        const exclusions = PathFilter.make([
          ...builtins.rules,
          ...Array.map(local, (pattern) => PathFilter.exclude(pattern))
        ])
        // The filesystem root itself has no name for PathFilter to match.
        const externalExclusions = PathFilter.make(
          Array.map(external, (pattern) => PathFilter.exclude(pattern === "/" ? "**" : `./${pattern}`))
        )
        const eligible = (file: string) => {
          if (includedFiles !== undefined && !includedFiles.has(file)) return false
          const relative = globPath(path.relative(project, volumePath(file)))
          const absolute = globPath(volumePath(file))
          if (PathFilter.excludes(externalExclusions, absolute)) return false
          if (outside(relative)) return !PathFilter.excludes(builtins, absolute)
          return !excludeRoot && !PathFilter.excludes(exclusions, relative)
        }
        const cwd = path.resolve()
        const matches = yield* Effect.forEach(
          params.include,
          (pattern) => {
            const include = splitPattern(cwd, pattern).pattern
            if (outside(include)) return fs.glob(include)
            if (excludeRoot) return Effect.succeed([])
            const selection = PathFilter.select([PathFilter.include(include, { dot: false }), ...exclusions.rules])
            return fs.glob(selection, { root })
          },
          { concurrency: "unbounded" }
        )
        const resolved = pipe(
          matches,
          Array.flatten,
          Array.map((file) => path.resolve(context.configRoot, file)),
          Array.dedupe
        )
        // Recheck matches from outside globs and resolve aliases before any source reads or decisions.
        const candidates = Array.filter(resolved, eligible)
        const targets = yield* Effect.forEach(candidates, canonicalPath, { concurrency: "unbounded" })
        const paths = yield* Effect.filter(
          pipe(targets, Array.filter(Predicate.isNotUndefined), Array.dedupe, Array.filter(eligible)),
          flow(
            fs.stat,
            Effect.map((info) => info.type === "File")
          ),
          { concurrency: "unbounded" }
        )
        const results = yield* Effect.forEach(
          paths,
          Effect.fn("CheckTraits.file")(function* (file) {
            yield* Effect.annotateCurrentSpan({ "source.path": file })
            const text = yield* fs.readFileString(file).pipe(context.asFileRead)
            const activeTraits = pipe(traits, excludeIgnored(text))
            const outcomes = yield* Effect.forEach(
              Array.chunksOf(String.split(text, "\n"), 200),
              Effect.fnUntraced(function* (lines, index) {
                const startLine = index * 200 + 1
                const source = Source.make({
                  text: Array.join(lines, "\n"),
                  location: SourceLocation.cases.File.make({ path: file, startLine })
                })
                const evaluated = yield* evaluateCachedTraits(activeTraits, source, params.circumstances).pipe(
                  Effect.map(
                    flow(
                      Array.filter(Evaluation.requiresReview),
                      Array.map((evaluation) =>
                        CheckReport.Finding.make({
                          traitName: evaluation.trait.name,
                          assessment: evaluation.assessment
                        })
                      ),
                      Result.succeed
                    )
                  ),
                  // One oversized chunk must not discard the findings for everything else. Other failures still do.
                  Effect.catchTags({
                    TraitAssessmentTooLargeError: (error) =>
                      Effect.succeed(Result.fail({ startLine, reason: error.message }))
                  })
                )
                return Result.map(evaluated, (findings) =>
                  Array.isArrayNonEmpty(findings)
                    ? CheckReport.Chunk.make({ startLine, text: source.text, findings })
                    : undefined
                )
              }),
              { concurrency: "unbounded" }
            )
            const [assessed, oversized] = Array.partition(outcomes, identity)
            const chunks = Array.filter(assessed, Predicate.isNotUndefined)
            const revision = yield* CheckReport.revision(text)
            return {
              file: Array.isArrayNonEmpty(chunks) ? CheckReport.File.make({ path: file, revision, chunks }) : undefined,
              unassessed: Array.isArrayNonEmpty(oversized)
                ? CheckReport.Unassessed.make({
                    path: file,
                    startLines: Array.map(oversized, (chunk) => chunk.startLine),
                    reason: oversized[0].reason
                  })
                : undefined
            }
          }),
          { concurrency: "unbounded" }
        )
        const unassessed = pipe(
          results,
          Array.map((result) => result.unassessed),
          Array.filter(Predicate.isNotUndefined)
        )
        return CheckReport.compact({
          traits,
          files: pipe(
            results,
            Array.map((result) => result.file),
            Array.filter(Predicate.isNotUndefined)
          ),
          ...(Array.isArrayNonEmpty(unassessed) ? { unassessed } : {})
        })
      }, Effect.catchCause(ToolExecutionError.fromCause))
    }
  })
)
