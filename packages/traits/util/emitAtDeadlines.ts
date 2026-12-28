import { Clock, Effect, type Option, Stream } from "effect"

/** Emit now and at each deadline in epoch milliseconds that the effect then returns, until it returns none. */
export const emitAtDeadlines = <E, R>(next: Effect.Effect<Option.Option<number>, E, R>) =>
  Stream.paginate(
    0,
    Effect.fnUntraced(function* (deadline: number) {
      const now = yield* Clock.currentTimeMillis
      if (deadline > now) {
        yield* Effect.sleep(deadline - now)
      }
      return [[undefined], yield* next] as const
    })
  )
