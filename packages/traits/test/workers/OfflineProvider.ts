import * as Predicate from "effect/Predicate"

/** Printed to stderr for each request the model is sent. */
export const marker = "offline-provider-request"

/** Answers every model request with one suspicion, without the network. */
export const fetch: typeof globalThis.fetch = (request) => {
  const { hostname } = new URL(Predicate.hasProperty(request, "url") ? request.url : request)
  if (hostname === "registry.npmjs.org") {
    return Promise.resolve(Response.json({ version: "0.0.1" }))
  }
  if (hostname !== "api.openai.com") {
    return Promise.reject(new Error(hostname))
  }
  return suspicion("t0")
}

export const suspicion = (name: string) => {
  process.stderr.write(`${marker}\n`)
  return Promise.resolve(
    Response.json({
      answers: [
        {
          type: "choice",
          name,
          choice: "violating",
          confidence: 1,
          probabilities: [
            { value: "conforming", probability: 0 },
            { value: "violating", probability: 1 },
            { value: "not-applicable", probability: 0 }
          ]
        }
      ],
      usage: { input_tokens: 12, output_tokens: 3 }
    })
  )
}
