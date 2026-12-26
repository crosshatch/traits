import { Config, Context, Effect, Layer, Option } from "effect"
import { SecureRandom } from "effect/crypto"

export const envKey = "TRAITS_SESSION_ID"

/** A Traits invocation and the child processes whose usage belongs to it. */
export class TraitsSession extends Context.Service<
  TraitsSession,
  {
    /** Identifies this invocation, or the parent invocation when inherited. */
    readonly id: string
    /** True when this invocation received its session ID through TRAITS_SESSION_ID. */
    readonly inherited: boolean
  }
>()("traits/TraitsSession") {}

export const layer = Effect.gen(function* () {
  const parent = yield* Config.NonEmptyString(envKey).pipe(Config.option)
  return { id: Option.getOrElse(parent, () => SecureRandom.uuidV4Unsafe()), inherited: Option.isSome(parent) }
}).pipe(Layer.effect(TraitsSession))
