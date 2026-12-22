import { Effect, Option, pipe, Schema as S } from "effect"
import { McpSchema } from "effect/ai"

import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"

/** Only delegate an unanswered form. A decline or cancellation must never trigger a second prompt. */
export const make = Effect.fn("Elicitation.make")(function* <
  Form extends S.ConstraintDecoder<Record<string, unknown>>
>({
  message,
  schema,
  instructions
}: {
  readonly message: string
  readonly schema: Form
  readonly instructions: string
}) {
  const delegate = {
    action: "client" as const,
    instructions: `Use your native interactive question UI to ask the user. If unavailable, ask in chat. Wait for their explicit answer.\n\n${message}\n\n${instructions}`
  }
  const config = yield* Effect.serviceOption(CurrentTraitsConfig)
  if (Option.isSome(config) && config.value.elicitation === "client") return delegate
  const request = yield* pipe(
    {
      mode: "form",
      message,
      requestedSchema: S.toJsonSchemaDocument(schema, { onExcessProperty: "ignore" }).schema
    },
    S.decodeUnknownEffect(McpSchema.ElicitRequestFormParams),
    Effect.orElseSucceed(() => undefined)
  )
  if (request === undefined) return delegate
  const { getClient } = yield* McpSchema.McpServerClient
  const client = yield* getClient
  const result = yield* client.elicit(request).pipe(
    Effect.catchTags({ McpReverseOperationUnsupported: () => Effect.succeed(delegate) }),
    Effect.mapError((cause) => McpSchema.ElicitationDeclined.make({ request, cause }))
  )
  if (result.action !== "accept") return result
  const content = yield* pipe(
    result.content,
    S.decodeEffect(schema),
    Effect.mapError((cause) => McpSchema.ElicitationDeclined.make({ request, cause }))
  )
  return { action: "accept" as const, content }
}, Effect.scoped)
