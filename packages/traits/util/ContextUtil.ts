import * as Context from "effect/Context"
import * as Effect from "effect/Effect"

/** The named services of the running effect, to provide to effects that run after it. */
export const pick = <const Keys extends ReadonlyArray<Context.Key<any, any>>>(...keys: Keys) =>
  Effect.context<Context.Service.Identifier<Keys[number]>>().pipe(Effect.map(Context.pick(...keys)))
