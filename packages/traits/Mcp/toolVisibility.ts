import * as McpServer from "effect/ai/McpServer"
import type * as Tool from "effect/ai/Tool"
import type * as Toolkit from "effect/ai/Toolkit"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Record from "effect/Record"
import * as Semaphore from "effect/Semaphore"
import * as String from "effect/String"

/** Gate discovery and invocation together, rechecking after calls. Unspecified tools stay visible. */
export const toolVisibility = <Tools extends Record<string, Tool.Any>, State>({
  toolkit,
  state,
  rules
}: {
  readonly toolkit: Toolkit.Toolkit<Tools>
  readonly state: Effect.Effect<State>
  readonly rules: { readonly [Name in keyof NoInfer<Tools>]?: (state: NoInfer<State>) => boolean }
}) => {
  const names = Record.keys(toolkit.tools)
  const visible = Effect.map(state, (value) => Array.filter(names, (name) => rules[name]?.(value) ?? true))
  const same = Array.makeEquivalence(String.Equivalence)
  const visibility = McpServer.visibility(({ target }) => {
    const rule = Record.has(rules, target) ? rules[target] : undefined
    return rule === undefined ? Effect.succeed(true) : Effect.map(state, rule)
  })
  const notify = McpServer.middleware(
    Effect.gen(function* () {
      const { notifications } = yield* McpServer.McpServer
      const lock = yield* Semaphore.make(1)
      let previous = yield* visible
      const refresh = lock.withPermit(
        Effect.gen(function* () {
          const current = yield* visible
          if (same(previous, current)) {
            return
          }
          previous = current
          yield* notifications["notifications/tools/list_changed"]({})
        })
      )
      return (effect, request) => (request.method === "tools/call" ? Effect.ensuring(effect, refresh) : effect)
    })
  )
  return visibility.combine(notify).layer
}
