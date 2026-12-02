import { expect, it } from "@effect/vitest"
import { Effect, Schema as S } from "effect"

import { TraitsConfig } from "../local/TraitsConfig/TraitsConfig.ts"

const decode = (subjectRequests?: unknown) =>
  S.decodeEffect(S.fromJsonString(TraitsConfig))(
    JSON.stringify({
      version: "0.5.16",
      models: { decision: { provider: "openai", model: "decision" } },
      ...(subjectRequests === undefined ? {} : { subjectRequests })
    })
  )

it.effect.each([
  ["nothing", undefined, { questionsPerRequest: 128, criteria: "once" }],
  ["only how many per request", { questionsPerRequest: 50 }, { questionsPerRequest: 50, criteria: "once" }],
  [
    "how earlier versions asked",
    { questionsPerRequest: 50, criteria: "everyQuestion" },
    { questionsPerRequest: 50, criteria: "everyQuestion" }
  ]
] as const)("asks subject questions as the configuration says, given %s", ([, given, expected]) =>
  Effect.gen(function* () {
    const config = yield* decode(given)
    expect(config.subjectRequests).toEqual(expected)
  })
)

it.effect.each([
  [{ questionsPerRequest: 0 }],
  [{ questionsPerRequest: 2.5 }],
  [{ questionsPerRequest: 129 }],
  [{ criteria: "never" }]
])("rejects subject requests set to %j", ([given]) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(decode(given))
    expect(error._tag).toBe("SchemaError")
  })
)
