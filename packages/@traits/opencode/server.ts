import * as NodeServices from "@effect/platform-node/NodeServices"
import { Plugin, Tool } from "@opencode/plugin/effect"
import type { ToolHooks } from "@opencode/plugin/effect/tool"
import { FileDiff } from "@opencode/schema/file-diff"
import { AbsolutePath } from "@opencode/schema/schema"
import * as Array from "effect/Array"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as S from "effect/Schema"

/** What a guard has to say about a call it lets through. */
export interface TraitsReport {
  /** Notes appended to the call's result, for the model to read alongside it. */
  readonly context?: ReadonlyArray<string> | undefined
}

/** What the model did that may break a trait. */
export type TraitSuspicionErrorReason = typeof TraitSuspicionErrorReason.Type
export const TraitSuspicionErrorReason = S.TaggedUnion({
  /** A tool call that may break the trait if it runs. */
  ToolCall: {},
  /** A file a tool wrote that may break the trait. */
  WrittenFile: {}
})

/** A trait the model may have broken, with the correction shown to it so it can correct course. */
export class TraitSuspicionError extends S.TaggedError<TraitSuspicionError, { readonly brand: unique symbol }>()(
  "TraitSuspicionError",
  {
    trait: S.String,
    correction: S.String,
    reason: TraitSuspicionErrorReason
  }
) {
  override get message() {
    return `${this.trait}: ${this.correction}`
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
export const CheckParams = Data.taggedEnum<CheckParams>()

/** Checks a tool call before it runs, or a file a tool wrote; context it returns is appended to the call's result. */
export type Check = (params: CheckParams) => Effect.Effect<void | TraitsReport, TraitSuspicionError>

/** A tool call that finished with a result. */
export type CompletedCall = Extract<ToolHooks["execute.after"], { readonly status: "completed" }>

/** The Code Mode tool a model calls with a script; the script's own tool calls run inside it. */
export const codeModeTool = "execute"

/** Paths a completed call left files at, as the tool reported them; deleted files are left out. */
export const writtenPaths = (event: CompletedCall): ReadonlyArray<string> => {
  // What a call wrote, read the way core reads it: the `FileDiff.Info` list a tool reports in `metadata.files`, or, for
  // the built-in `write`, which reports none, its input's path. Core does not export its reader publicly.
  const reported = pipe(
    event.result.metadata,
    S.decodeUnknownOption(S.Struct({ files: S.Array(FileDiff.Info) })),
    Option.getOrUndefined
  )
  if (reported !== undefined) {
    return pipe(
      reported.files,
      Array.filter((file) => file.status !== "deleted"),
      Array.map((file) => file.file)
    )
  }
  if (event.tool !== "write") {
    return []
  }
  return pipe(
    event.input,
    S.decodeUnknownOption(S.Struct({ path: S.String })),
    Option.match({ onNone: () => [], onSome: (input) => [input.path] })
  )
}

const text = (text: string): Tool.TextContent => ({ type: "text", text })

/** The result with `notes` after its content and after a string output, which Code Mode returns instead. */
export const withNotes = (result: Tool.Result, notes: ReadonlyArray<string>): Tool.Result => {
  const { content } = result
  const output: unknown = result.output
  return {
    ...result,
    content: [
      ...Match.value(content ?? []).pipe(
        Match.when(Match.string, (value) => [text(value)]),
        Match.when(
          (items) => Array.isReadonlyArrayNonEmpty(items),
          (items) => items
        ),
        Match.orElse(() =>
          // oxlint-disable-next-line effecttsgo/global-json -- Tool results are built synchronously for the opencode hook.
          output === undefined ? [] : [text(Predicate.isString(output) ? output : JSON.stringify(output))]
        )
      ),
      ...Array.map(notes, text)
    ],
    ...(Predicate.isString(output) ? { output: Array.join([output, ...notes], "\n\n") } : {})
  }
}

/** The context a file's check returned, or the line that tells the model what is wrong with the file. */
/** List the context from successful checks before any suspicions. */
const fileNotes = (outcomes: ReadonlyArray<Result.Result<ReadonlyArray<string>, string>>) => {
  const [contexts, problems] = Array.separate(outcomes)
  const notes = Array.flatten(contexts)
  if (Array.isReadonlyArrayNonEmpty(problems)) {
    notes.push(
      Array.join(
        [
          "Trait suspicions in the files this call wrote. Rewrite them to fix every violation; the result is checked again.",
          ...problems
        ],
        "\n"
      )
    )
  }
  return notes
}

/** The traits plugin, which checks tool calls and the files they write and adds what it finds to each call's result. */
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
        Effect.fn("TraitsPlugin.beforeTool")(function* (event) {
          const verdict = yield* check(CheckParams.Tool({ event })).pipe(
            Effect.catchReason(
              "TraitSuspicionError",
              "ToolCall",
              (_, suspicion) => Tool.Error.make({ message: suspicion.message }),
              (_, suspicion) => Effect.die(suspicion)
            ),
            Effect.catchDefect((defect) =>
              Effect.logError("Tool guard crashed", defect).pipe(
                Effect.andThen(
                  Tool.Error.make({
                    message: `The guard failed to check this call`,
                    error: defect
                  })
                )
              )
            )
          )
          if (verdict?.context !== undefined && Array.isReadonlyArrayNonEmpty(verdict.context)) {
            pending.set(event.id, verdict.context)
          }
          if (event.tool === codeModeTool && !event.codemode) {
            scripts.set(event.messageID, [])
          }
        })
      )

      /** Checks each file the call wrote. */
      const checkWritten = Effect.fnUntraced(function* (event: CompletedCall) {
        const paths = writtenPaths(event)
        if (Array.isReadonlyArrayEmpty(paths)) {
          return []
        }
        // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- The plugin API types session errors as `unknown`; a failure here is unexpected, so it becomes a defect.
        const { location } = yield* ctx.session.get({ sessionID: event.sessionID }).pipe(Effect.orDie)
        const { directory } = location
        const files = new Set(Array.map(paths, (written) => AbsolutePath.make(path.resolve(directory, written))))
        /** Checks one file, a crash counting as a suspicion of that file. */
        const checkFile = (file: AbsolutePath): Effect.Effect<Result.Result<ReadonlyArray<string>, string>> => {
          const relative = path.relative(directory, file)
          const shown = relative === "" ? file : relative
          return fs.readFileString(file).pipe(
            Effect.flatMap((content) => check(CheckParams.Artifact({ artifact: { path: file, content } }))),
            Effect.map((report) => Result.succeed(report?.context ?? [])),
            Effect.catchReason(
              "TraitSuspicionError",
              "WrittenFile",
              (_, suspicion) => Effect.succeed(Result.fail(`- ${shown}: ${suspicion.message}`)),
              (_, suspicion) => Effect.die(suspicion)
            ),
            Effect.catchCause((cause) =>
              Effect.logError("Trait check of a written file failed", file, cause).pipe(
                Effect.as(Result.fail(`- ${shown}: The trait check failed to run on this file`))
              )
            )
          )
        }
        return yield* Effect.forEach(files, checkFile, { concurrency: 8 })
      })

      yield* ctx.tool.hook(
        "execute.after",
        Effect.fn("TraitsPlugin.afterTool")(function* (event) {
          const context = pending.get(event.id) ?? []
          pending.delete(event.id)
          const inner = event.tool === codeModeTool && !event.codemode ? scripts.get(event.messageID) : undefined
          if (inner !== undefined) {
            scripts.delete(event.messageID)
          }
          if (event.status !== "completed") {
            return
          }
          const outcomes = yield* checkWritten(event).pipe(
            Effect.catchCause((cause) =>
              Effect.logError("Trait check of written files failed", cause).pipe(
                Effect.as([Result.fail("- (written files): The trait check failed to run")])
              )
            )
          )
          const own = [...context, ...fileNotes(outcomes)]
          if (event.codemode) {
            scripts.get(event.messageID)?.push(...own)
          }
          const notes = [...own, ...(inner ?? [])]
          if (Array.isReadonlyArrayNonEmpty(notes)) {
            event.result = withNotes(event.result, notes)
          }
        })
      )
    }, Effect.provide(NodeServices.layer))
  })

/** Until the trait check lands: marks each moment the plugin is asked to check, in the server log and the result. */
export default make((params) => {
  const marker = `traits:${params._tag === "Tool" ? `tool ${params.event.tool}` : `artifact ${params.artifact.path}`}`
  return Effect.logInfo(marker).pipe(Effect.as({ context: [marker] }))
})
