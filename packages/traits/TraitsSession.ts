import * as Config from "effect/Config"
import * as Context from "effect/Context"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"

export const envKey = "TRAITS_SESSION_ID"

/** A Traits invocation and the child processes it started. */
export class TraitsSession extends Context.Service<
  TraitsSession,
  {
    /** Identifies this invocation, or the parent invocation when nested. */
    readonly id: string
    /** True when this invocation received its session ID through TRAITS_SESSION_ID. */
    readonly nested: boolean
  }
>()("traits/TraitsSession") {}

export const layer = Effect.gen(function* () {
  const parent = yield* Config.NonEmptyString(envKey).pipe(Config.option)
  return { id: Option.getOrElse(parent, () => SecureRandom.uuidV4Unsafe()), nested: Option.isSome(parent) }
}).pipe(Layer.effect(TraitsSession))
