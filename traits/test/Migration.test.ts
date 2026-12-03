import { expect, it } from "@effect/vitest"
import { Effect, String } from "effect"

import * as Migration from "../_util/Migration.ts"
import * as Trait from "../Trait.ts"

const older = String.trimStart(
  String.stripMargin(`
|---
|name: effect-aware-tests
|purpose: Keep Effect execution under the test framework's lifecycle.
|subject: Tests executing Effects.
|requirement: Use @effect/vitest for Effect tests.
|applicability: |-
|  File types or languages: text/typescript.
|  Exception: framework-specific harnesses.
|---
|\`\`\`diff
|-Effect.runPromise(load)
|+it.effect("loads", load)
|\`\`\`
`)
)

it.effect(
  "maps requirement to assertion, appends applicability to subject, and keeps the body",
  Effect.fnUntraced(function* () {
    const outcome = yield* Migration.migrate(older, "/traits/effect-aware-tests.md")
    if (outcome._tag !== "Migrated") return expect.unreachable(`Expected Migrated, received ${outcome._tag}`)
    expect(outcome.mergedApplicability).toBe(true)
    const trait = yield* Trait.parse(outcome.text, "/traits/effect-aware-tests.md")
    expect(trait).toMatchObject({
      name: "effect-aware-tests",
      subject:
        "Tests executing Effects. File types or languages: text/typescript. Exception: framework-specific harnesses.",
      assertion: "Use @effect/vitest for Effect tests."
    })
    expect(trait.body).toBe('```diff\n-Effect.runPromise(load)\n+it.effect("loads", load)\n```\n')
  })
)

it.effect(
  "is idempotent and leaves current files alone",
  Effect.fnUntraced(function* () {
    const first = yield* Migration.migrate(older, "/traits/effect-aware-tests.md")
    if (first._tag !== "Migrated") return expect.unreachable(`Expected Migrated, received ${first._tag}`)
    const second = yield* Migration.migrate(first.text, "/traits/effect-aware-tests.md")
    expect(second).toEqual({ _tag: "Current" })
  })
)

it.effect(
  "keeps a subject-less applicability as the subject",
  Effect.fnUntraced(function* () {
    const text = "---\nname: only-applicability\npurpose: Why.\nrequirement: Do it.\napplicability: Always.\n---\n"
    const outcome = yield* Migration.migrate(text, "/traits/only-applicability.md")
    if (outcome._tag !== "Migrated") return expect.unreachable(`Expected Migrated, received ${outcome._tag}`)
    const trait = yield* Trait.parse(outcome.text, "/traits/only-applicability.md")
    expect(trait).toMatchObject({
      subject: "Always.",
      assertion: "Do it."
    })
  })
)

it.effect(
  "skips files it cannot map faithfully instead of guessing",
  Effect.fnUntraced(function* () {
    const migrate = (text: string) => Migration.migrate(text, "/traits/example.md")
    const unmapped = yield* migrate("---\nname: example\npurpose: Why.\nrequirement: Do it.\nwhen: Always.\n---\n")
    expect(unmapped).toMatchObject({ _tag: "Skipped", reason: expect.stringContaining("when") })
    const overlong = yield* migrate(
      `---\nname: example\npurpose: Why.\nrequirement: Do it.\nsubject: ${String.repeat(501)("a")}\n---\n`
    )
    expect(overlong).toMatchObject({ _tag: "Skipped", reason: expect.stringContaining("would not be valid") })
    const overlongMerge = yield* migrate(
      `---\nname: example\npurpose: Why.\nrequirement: Do it.\napplicability: ${String.repeat(501)("a")}\n---\n`
    )
    expect(overlongMerge).toMatchObject({ _tag: "Skipped", reason: expect.stringContaining("too long") })
    const newer = yield* migrate("---\nname: example\npurpose: Why.\nseverity: high\n---\n")
    expect(newer).toMatchObject({ _tag: "Skipped", reason: expect.stringContaining("newer") })
    const malformed = yield* migrate("not a trait")
    expect(malformed).toMatchObject({ _tag: "Skipped" })
  })
)
