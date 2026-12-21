import { NodeServices } from "@effect/platform-node"
import { Plugin, Tool } from "@opencode/plugin/effect"
import type { ToolHooks } from "@opencode/plugin/effect/tool"
import { FileDiff } from "@opencode/schema/file-diff"
import { AbsolutePath } from "@opencode/schema/schema"
import { Array, type Data, Effect, FileSystem, Match, Option, Path, pipe, Schema as S } from "effect"

/** What a guard has to say about a call it lets through. */
export interface TraitsReport {
  /** Notes appended to the call's result, for the model to read alongside it. */
  readonly context?: ReadonlyArray<string> | undefined
}

/** A trait the model broke; the reason is shown to it so it can correct course. */
export class TraitViolation extends S.TaggedError<TraitViolation>()("TraitViolation", {
  reason: S.String
}) {
  override get message() {
    return this.reason
  }
}

/** A file as a tool left it on disk. */
export interface Artifact {
  readonly path: AbsolutePath
  readonly content: string
}

export type CheckParams = Data.TaggedEnum<{
  readonly Tool: {
    readonly event: Readonly<ToolHooks["execute.before"]>
  }
  readonly Artifact: {
    readonly artifact: Artifact
  }
}>

/**
 * Checks a tool call before it runs, where a violation stops the call, or a file a tool wrote, where a violation is
 * returned to the model with the call's result for it to rewrite. Context in either case is appended to the result.
 */
export type Check = (params: CheckParams) => Effect.Effect<void | TraitsReport, TraitViolation>

/** A tool call that finished with a result. */
export type CompletedCall = Extract<ToolHooks["execute.after"], { readonly status: "completed" }>

/** The Code Mode tool a model calls with a script; the script's own tool calls run inside it. */
export const codeModeTool = "execute"

// What a call wrote, read the way core reads it: the `FileDiff.Info` list a tool reports in `metadata.files`, or, for
// the built-in `write`, which reports none, its input's path. Core does not export its reader publicly.
const FilesMetadata = S.Struct({ files: S.Array(FileDiff.Info) })
const WriteInput = S.Struct({ path: S.String })

/** Paths a completed call left files at, as the tool reported them; deleted files are left out. */
export const writtenPaths = (event: CompletedCall): ReadonlyArray<string> => {
  const reported = pipe(event.result.metadata, S.decodeUnknownOption(FilesMetadata))
  if (Option.isSome(reported)) {
    return pipe(
      reported.value.files,
      Array.filter((file) => file.status !== "deleted"),
      Array.map((file) => file.file)
    )
  }
  if (event.tool !== "write") return []
  return pipe(
    event.input,
    S.decodeUnknownOption(WriteInput),
    Option.match({ onNone: () => [], onSome: ({ path }) => [path] })
  )
}

const text = (text: string): Tool.TextContent => ({ type: "text", text })

/**
 * The result with `notes` after its content, which a model reads, and after a string output, which Code Mode returns in
 * place of the content.
 */
export const withNotes = (result: Tool.Result, notes: ReadonlyArray<string>): Tool.Result => {
  const { content } = result
  const output: unknown = result.output
  const existing = Match.value(content ?? []).pipe(
    Match.when(Match.string, (value) => [text(value)]),
    Match.when(
      (items) => items.length > 0,
      (items) => items
    ),
    Match.orElse(() =>
      output === undefined ? [] : [text(typeof output === "string" ? output : JSON.stringify(output))]
    )
  )
  return {
    ...result,
    content: [...existing, ...Array.map(notes, text)],
    ...(typeof output === "string" ? { output: Array.join([output, ...notes], "\n\n") } : {})
  }
}

/** What checking one written file found. */
interface FileOutcome {
  readonly path: string
  readonly violation?: TraitViolation | undefined
  readonly context: ReadonlyArray<string>
}

/** Lists violations by file, asking the model to rewrite. */
const violationNote = (found: ReadonlyArray<FileOutcome>) =>
  Array.join(
    [
      "Trait violations in the files this call wrote. Rewrite them to fix every violation; the result is checked again.",
      ...Array.flatMap(found, ({ path, violation }) =>
        violation === undefined ? [] : [`- ${path}: ${violation.reason}`]
      )
    ],
    "\n"
  )

/** The notes checking a call's written files adds to its result: each check's context, then any violations. */
const fileNotes = (outcomes: ReadonlyArray<FileOutcome>) => [
  ...Array.flatMap(outcomes, (outcome) => outcome.context),
  ...(Array.some(outcomes, (outcome) => outcome.violation !== undefined) ? [violationNote(outcomes)] : [])
]

/**
 * The traits plugin, checking tool calls and the files they write. Each call's result carries what was found for it; a
 * model's Code Mode call also carries what was found for the calls its script made, since a script may drop their
 * results.
 */
export const make = (check: Check) =>
  Plugin.define({
    id: "traits",
    effect: Effect.fnUntraced(function* (ctx) {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      // Context a guard asked for, held from its call's start until the result it annotates is ready.
      const pending = new Map<Tool.CallID, ReadonlyArray<string>>()
      // Notes for the calls a running Code Mode script made, by the message of the model's call that runs it.
      const scripts = new Map<ToolHooks["execute.after"]["messageID"], Array<string>>()

      yield* ctx.tool.hook(
        "execute.before",
        Effect.fn(function* (event) {
          const verdict = yield* check({ _tag: "Tool", event }).pipe(
            Effect.mapError((violation) => Tool.Error.make({ message: violation.message })),
            Effect.catchDefect((defect) =>
              Effect.logError("Tool guard crashed", defect).pipe(
                Effect.andThen(
                  Tool.Error.make({
                    message: `The guard failed to evaluate this call`,
                    error: defect
                  })
                )
              )
            )
          )
          if (verdict?.context !== undefined && verdict.context.length > 0) {
            pending.set(event.id, verdict.context)
          }
          if (event.tool === codeModeTool && !event.codemode) scripts.set(event.messageID, [])
        })
      )

      /** Checks one file, a crash counting as a violation of that file. */
      const checkFile = (directory: string, file: AbsolutePath): Effect.Effect<FileOutcome> => {
        const shown = path.relative(directory, file) || file
        return fs.readFileString(file).pipe(
          Effect.flatMap((content) => check({ _tag: "Artifact", artifact: { path: file, content } })),
          Effect.map((report) => ({ path: shown, context: report?.context ?? [] })),
          Effect.catchTag("TraitViolation", (violation) => Effect.succeed({ path: shown, violation, context: [] })),
          Effect.catchCause((cause) =>
            Effect.logError("Trait check of a written file failed", file, cause).pipe(
              Effect.as({
                path: shown,
                violation: TraitViolation.make({
                  reason: "The trait check failed to run on this file"
                }),
                context: []
              })
            )
          )
        )
      }

      /** Checks each file the call wrote. */
      const checkWritten = Effect.fnUntraced(function* (event: CompletedCall) {
        const paths = writtenPaths(event)
        if (paths.length === 0) return []
        // The plugin API types session errors as `unknown`; a failure here is unexpected, so it becomes a defect.
        // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context
        const session = yield* ctx.session.get({ sessionID: event.sessionID }).pipe(Effect.orDie)
        const { directory } = session.location
        const files = new Set(Array.map(paths, (written) => AbsolutePath.make(path.resolve(directory, written))))
        const checkOne = (file: AbsolutePath) => checkFile(directory, file)
        return yield* Effect.forEach(files, checkOne, { concurrency: "unbounded" })
      })

      yield* ctx.tool.hook(
        "execute.after",
        Effect.fn(function* (event) {
          const context = pending.get(event.id) ?? []
          pending.delete(event.id)
          const inner = event.tool === codeModeTool && !event.codemode ? scripts.get(event.messageID) : undefined
          if (inner !== undefined) scripts.delete(event.messageID)
          if (event.status !== "completed") return
          const outcomes = yield* checkWritten(event).pipe(
            Effect.catchCause((cause) =>
              Effect.logError("Trait check of written files failed", cause).pipe(
                Effect.as([
                  {
                    path: "(written files)",
                    violation: TraitViolation.make({ reason: "The trait check failed to run" }),
                    context: []
                  }
                ])
              )
            )
          )
          const own = [...context, ...fileNotes(outcomes)]
          if (event.codemode) scripts.get(event.messageID)?.push(...own)
          const notes = [...own, ...(inner ?? [])]
          if (notes.length > 0) event.result = withNotes(event.result, notes)
        })
      )
    }, Effect.provide(NodeServices.layer))
  })

/** Until the trait check lands: marks each moment the plugin is asked to check, in the server log and the result. */
export default make((params) => {
  const marker = params._tag === "Tool" ? `traits:tool ${params.event.tool}` : `traits:artifact ${params.artifact.path}`
  return Effect.logInfo(marker).pipe(Effect.as({ context: [marker] }))
})
