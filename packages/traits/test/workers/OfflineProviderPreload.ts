import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as String from "effect/String"

import * as OfflineProvider from "./OfflineProvider.ts"

globalThis.fetch = (request, init) => {
  const outgoing = new Request(request, init)
  const { hostname } = new URL(outgoing.url)
  if (hostname !== "api.openai.com") {
    return OfflineProvider.fetch(outgoing)
  }
  return Effect.promise(() => outgoing.text()).pipe(
    Effect.flatMap((body) => {
      if (!String.includes(body, '"c0"')) {
        return Effect.promise(() => OfflineProvider.fetch(outgoing))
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
