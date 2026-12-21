import { Array, Effect, Record, Semaphore, Stream, String } from "effect"
import { McpServer, type Tool, type Toolkit } from "effect/ai"

/**
 * Gate discovery and invocation together. Unspecified tools stay visible.
 * Recheck on external changes and after calls, including failed calls.
 */
export const toolVisibility = <Tools extends Record<string, Tool.Any>, State>(
  toolkit: Toolkit.Toolkit<Tools>,
  state: Effect.Effect<State>,
  rules: { readonly [Name in keyof NoInfer<Tools>]?: (state: NoInfer<State>) => boolean },
  changes: Stream.Stream<void> = Stream.empty
) => {
  const names = Record.keys(toolkit.tools)
  const visible = Effect.map(state, (value) => Array.filter(names, (name) => rules[name]?.(value) ?? true))
  const same = Array.makeEquivalence(String.Equivalence)
  const visibility = McpServer.visibility(({ target }) => {
    const rule = Record.has(rules, target) ? rules[target] : undefined
    return rule === undefined ? Effect.succeed(true) : Effect.map(state, rule)
  })
  const notify = McpServer.middleware(
    Effect.gen(function* () {
      const server = yield* McpServer.McpServer
      const lock = yield* Semaphore.make(1)
      let previous = yield* visible
      const refresh = lock.withPermit(
        Effect.gen(function* () {
          const current = yield* visible
          if (same(previous, current)) return
          previous = current
          yield* server.notifications["notifications/tools/list_changed"]({})
        })
      )
      yield* changes.pipe(
        Stream.runForEach(() => refresh),
        Effect.forkScoped
      )
      return (effect, { method }) => (method === "tools/call" ? Effect.ensuring(effect, refresh) : effect)
    })
  )
  return visibility.combine(notify).layer
}
