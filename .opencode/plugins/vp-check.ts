import { NodeServices } from "@effect/platform-node"
import { Plugin } from "@opencode/plugin/effect"
import { type CompletedCall, codeModeTool, withNotes, writtenPaths } from "@traits/opencode/server"
import { Array, Effect, Path, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

type SessionID = CompletedCall["sessionID"]

export default Plugin.define({
  id: "traits.vp-check",
  effect: Effect.fnUntraced(function* (ctx) {
    const path = yield* Path.Path
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    // Notes for the calls a running Code Mode script made, by the message of the model's call that runs it.
    const scripts = new Map<CompletedCall["messageID"], Array<string>>()
    // Files a session's steps changed by any means, and those a tool call's result already reported on.
    const changed = new Map<SessionID, Set<string>>()
    const reviewed = new Map<SessionID, Set<string>>()

    const remember = (sets: Map<SessionID, Set<string>>, sessionID: SessionID, files: Iterable<string>) => {
      const found = sets.get(sessionID) ?? new Set<string>()
      for (const file of files) found.add(file)
      sets.set(sessionID, found)
    }

    // The plugin API types session errors as `unknown`; a failure from it is unexpected, so it becomes a defect.
    const directoryOf = (sessionID: SessionID) =>
      // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context
      ctx.session.get({ sessionID }).pipe(
        Effect.orDie,
        Effect.map((session) => session.location.directory)
      )

    /** Runs `vp check` on the files, and gives whether it passed along with what it reported. */
    const vp = Effect.fnUntraced(function* (cwd: string, args: ReadonlyArray<string>) {
      const handle = yield* spawner.spawn(
        ChildProcess.make("pnpm", ["exec", "effect-tsgo", "vp", "check", "--no-error-on-unmatched-pattern", ...args], {
          cwd
        })
      )
      const all = handle.all.pipe(Stream.decodeText, Stream.mkString)
      const [output, exitCode] = yield* Effect.all([all, handle.exitCode], { concurrency: "unbounded" })
      const lines = Array.filter(
        String.split("\n")(output),
        (line) => !String.startsWith("note: You are running")(line)
      )
      return { ok: exitCode === 0, output: String.trim(Array.join(lines, "\n")) }
    }, Effect.scoped)

    /** Fixes what `vp check` can in the files under `directory`, then notes what it could not. */
    const lint = Effect.fnUntraced(function* (directory: string, candidates: ReadonlyArray<string>) {
      const files = Array.dedupe(
        Array.filter(
          Array.map(candidates, (file) => path.resolve(directory, file)),
          (file) => !String.startsWith("..")(path.relative(directory, file))
        )
      )
      if (files.length === 0) return []
      yield* vp(directory, ["--fix", ...files])
      const report = yield* vp(directory, files)
      return report.ok ? [] : [`vp check reported issues that need manual fixes:\n${report.output}`]
    })

    /** Reviews the files a call reported writing. */
    const review = Effect.fnUntraced(function* (event: CompletedCall) {
      const written = writtenPaths(event)
      if (written.length === 0) return []
      const directory = yield* directoryOf(event.sessionID)
      remember(
        reviewed,
        event.sessionID,
        Array.map(written, (file) => path.resolve(directory, file))
      )
      return yield* lint(directory, written)
    })

    const warn = (message: string) => (cause: unknown) => Effect.logWarning(message, cause).pipe(Effect.as([]))

    yield* ctx.tool.hook("execute.before", (event) =>
      Effect.sync(() => {
        if (event.tool === codeModeTool && !event.codemode) scripts.set(event.messageID, [])
      })
    )

    yield* ctx.tool.hook(
      "execute.after",
      Effect.fn(function* (event) {
        const inner = event.tool === codeModeTool && !event.codemode ? scripts.get(event.messageID) : undefined
        if (inner !== undefined) scripts.delete(event.messageID)
        if (event.status !== "completed") return
        const own = yield* review(event).pipe(Effect.catchCause(warn("vp check failed to run")))
        if (event.codemode) scripts.get(event.messageID)?.push(...own)
        const notes = [...own, ...(inner ?? [])]
        if (notes.length > 0) event.result = withNotes(event.result, notes)
      })
    )

    // Edits no tool result reports, such as a shell command's, show up in the files each step's snapshots differ by.
    yield* ctx.event.subscribe({ types: ["session.step.ended"] }).pipe(
      Stream.runForEach((event) =>
        Effect.gen(function* () {
          const { sessionID, files } = event.data
          if (files === undefined || files.length === 0) return
          const directory = yield* directoryOf(sessionID)
          remember(
            changed,
            sessionID,
            Array.map(files, (file) => path.resolve(directory, file))
          )
        }).pipe(Effect.catchCause(warn("vp check could not read a step's files")))
      ),
      Effect.catchCause(warn("vp check stopped watching steps")),
      Effect.forkScoped
    )

    // Just before the session goes idle, checks the changed files no tool result reported on, and wakes the model
    // with what is left to fix.
    yield* ctx.session.hook(
      "experimental.idle",
      Effect.fn(
        function* ({ sessionID }) {
          // The step's event can trail the idle hook a little.
          yield* Effect.sleep("100 millis")
          const seen = reviewed.get(sessionID)
          const unreviewed = Array.filter([...(changed.get(sessionID) ?? [])], (file) => seen?.has(file) !== true)
          changed.delete(sessionID)
          reviewed.delete(sessionID)
          if (unreviewed.length === 0) return
          const directory = yield* directoryOf(sessionID)
          const notes = yield* lint(directory, unreviewed)
          if (notes.length === 0) return
          // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context
          yield* ctx.session.synthetic({ sessionID, text: Array.join(notes, "\n\n") }).pipe(Effect.orDie)
        },
        Effect.catchCause(warn("vp check failed to review changed files"))
      )
    )
  }, Effect.provide(NodeServices.layer))
})
