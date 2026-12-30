import * as McpSchema from "effect/ai/McpSchema"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as S from "effect/Schema"

import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"

/** An answer the user may pick, with what the agent does next when they pick it. */
type PromptOption = typeof PromptOption.Type
const PromptOption = S.Struct({ label: S.String, next: S.String })

/** A question for the agent to relay when no native form is shown. */
export type Prompt = typeof Prompt.Type
export const Prompt = S.Struct({
  question: S.String,
  options: S.Array(PromptOption)
})

/** A single block for callers whose tool results carry instructions only. */
export const text = (params: { readonly prompt: Prompt; readonly instructions: string }) =>
  `${params.instructions}\n\n${params.prompt.question}`

/** Delegates to the agent unless forms are configured and supported. A decline or cancellation of a form must never trigger a second prompt. */
export const make = Effect.fn("Elicitation.make")(function* <
  Form extends S.ConstraintDecoder<Record<string, unknown>>
>({
  message,
  schema,
  options = [],
  instructions
}: {
  readonly message: string
  readonly schema: Form
  readonly options?: ReadonlyArray<PromptOption>
  readonly instructions?: string
}) {
  const delegate = {
    action: "agent" as const,
    prompt: { question: message, options },
    instructions: Array.join(
      Array.filter(
        [
          "Ask the user with your native interactive question UI, or in chat if unavailable. Use question verbatim as the whole question text. Do not paraphrase, shorten, restyle or add to it, and do not move any of it into option descriptions or previews.",
          Array.isReadonlyArrayNonEmpty(options)
            ? "Offer exactly the listed options by label. Wait for an explicit answer, then follow that option's next. Never infer an answer."
            : "Wait for an explicit answer. Never infer one.",
          instructions
        ],
        Predicate.isNotUndefined
      ),
      " "
    )
  }
  const config = yield* Effect.serviceOption(CurrentTraitsConfig).pipe(Effect.map(Option.getOrUndefined))
  if (config?.elicitation !== "form") {
    return delegate
  }
  const request = yield* pipe(
    {
      mode: "form",
      message,
      requestedSchema: S.toJsonSchemaDocument(schema, { onExcessProperty: "ignore" }).schema
    },
    S.decodeUnknownEffect(McpSchema.ElicitRequestFormParams),
    Effect.orElseSucceed(() => undefined)
  )
  if (request === undefined) {
    return delegate
  }
  const { getClient } = yield* McpSchema.McpServerClient
  const client = yield* getClient
  const result = yield* client.elicit(request).pipe(
    Effect.catchTags({ McpReverseOperationUnsupported: () => Effect.succeed(delegate) }),
    Effect.mapError((cause) => McpSchema.ElicitationDeclined.make({ request, cause }))
  )
  if (result.action !== "accept") {
    return result
  }
  return yield* pipe(
    result.content,
    S.decodeEffect(schema),
    Effect.mapBoth({
      onFailure: (cause) => McpSchema.ElicitationDeclined.make({ request, cause }),
      onSuccess: (content) => ({ action: "accept" as const, content })
    })
  )
}, Effect.scoped)
