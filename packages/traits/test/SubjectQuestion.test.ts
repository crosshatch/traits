import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Digest } from "effect/crypto"

import { TraitSubject } from "../Trait/TraitSubject.ts"
import * as SubjectQuestion from "../TraitRun/SubjectQuestion.ts"

const evidence = { location: "src/a.ts", version: "after", target: "if (x) y()" } as const
const subject = TraitSubject.make("TypeScript if statements.")

it.effect("finds what earlier versions remembered when criteria are said with every question", () =>
  Effect.gen(function* () {
    const earlierKey = yield* SubjectQuestion.keyOf(evidence, "everyQuestion")
    const earlierId = yield* SubjectQuestion.idOf(subject, "everyQuestion")
    // The digests earlier versions remembered this evidence and subject under.
    expect(earlierKey).toBe("07888bc9911c560fd3365e95b8b9011fd256e8840d517acadd09e2107a6fd9f7")
    expect(earlierId).toBe("45ab140bbe3b6b19b920a3c22a9aa6e194dcd0edeed6a9958a06922cbc932e90")
    // Said once, the wording is new, so the question is asked again.
    const key = yield* SubjectQuestion.keyOf(evidence, "once")
    const id = yield* SubjectQuestion.idOf(subject, "once")
    expect(key).not.toBe(earlierKey)
    expect(id).not.toBe(earlierId)
  }).pipe(Effect.provide(Digest.layerWebCrypto))
)
