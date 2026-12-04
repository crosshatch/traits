import { NodeServices } from "@effect/platform-node"
import type { Plugin } from "@opencode/plugin"
import type * as Tool from "@opencode/plugin/promise/tool"
import { Context, Effect, Path, Predicate, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

class ExecutionContext extends Context.Service<
  ExecutionContext,
  {
    readonly root: string
    readonly event: Extract<Tool.ToolHooks["execute.after"], { readonly status: "completed" }>
  }
>()("root/.opencode/plugins/vp-check/ExecutionContext") {}

/** Runs `vp check` with the arguments, and gives whether it passed along with what it reported. */
const vp = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
  const { root } = yield* ExecutionContext
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const handle = yield* spawner.spawn(
    ChildProcess.make("pnpm", ["exec", "effect-tsgo", "vp", "check", "--no-error-on-unmatched-pattern", ...args], {
      cwd: root
    })
  )
  const all = handle.all.pipe(Stream.decodeText, Stream.mkString)
  const [output, exitCode] = yield* Effect.all([all, handle.exitCode], { concurrency: "unbounded" })
  return { ok: exitCode === 0, output: String.trim(output) }
}, Effect.scoped)

/** Appends the review's note, if any, to the result the model sees. */
const annotated = Effect.gen(function* () {
  const { root, event } = yield* ExecutionContext
  const {
    result: { content }
  } = event
  const path = yield* Path.Path
  const { input } = event
  if (!Predicate.isObject(input) || !Predicate.hasProperty(input, "path") || !Predicate.isString(input.path)) {
    return undefined
  }
  const fileResolved = path.resolve(root, input.path)
  const file = String.startsWith("..")(path.relative(root, fileResolved)) ? undefined : fileResolved
  if (file === undefined) return undefined
  yield* vp(["--fix", file])
  const report = yield* vp([file])
  const note = report.ok ? undefined : `vp check reported issues that need manual fixes:\n${report.output}`
  if (note === undefined) return
  const existing = Predicate.isString(content) ? [{ type: "text" as const, text: content }] : (content ?? [])
  event.result = {
    ...event.result,
    content: [...existing, { type: "text", text: note }]
  }
})

export default {
  id: "traits.vp-check",
  setup: (ctx) => {
    const editTools = new Set(["edit", "write"])
    return ctx.tool
      .hook("execute.after", (event) =>
        event.status === "completed" && editTools.has(event.tool)
          ? annotated.pipe(
              Effect.catchCause(Effect.logWarning),
              Effect.provide(NodeServices.layer),
              Effect.provideService(ExecutionContext, { root: ctx.location.directory, event }),
              Effect.runPromise
            )
          : Promise.resolve()
      )
      .then((registration) => () => registration.dispose())
  }
} satisfies Plugin.Plugin
