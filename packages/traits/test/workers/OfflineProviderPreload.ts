import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import * as OfflineProvider from "./OfflineProvider.ts"

globalThis.fetch = (request, init) => {
  const outgoing = new Request(request, init)
  const { hostname } = new URL(outgoing.url)
  if (hostname !== "api.openai.com") {
    return OfflineProvider.fetch(outgoing)
  }
  return Effect.promise(() => outgoing.json()).pipe(
    Effect.flatMap(S.decodeUnknownEffect(S.Struct({ questions: S.NonEmptyArray(S.Struct({ name: S.String })) }))),
    Effect.flatMap(({ questions }) => {
      const { name } = questions[0]
      if (name !== "c0") {
        return Effect.promise(() => OfflineProvider.suspicion(name))
      }
      process.stderr.write(`${OfflineProvider.marker}\n`)
      return Effect.succeed(
        Response.json({
          answers: [
            {
              type: "choice",
              name: "c0",
              choice: "distinct",
              confidence: 1,
              probabilities: Array.map(["duplicate", "contradiction", "overlap", "distinct"], (value) => ({
                value,
                probability: Number(value === "distinct")
              }))
            }
          ],
          usage: { input_tokens: 12, output_tokens: 3 }
        })
      )
    }),
    Effect.runPromise
  )
}
