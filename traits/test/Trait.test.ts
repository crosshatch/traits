import { expect, it } from "@effect/vitest"
import { Array, Effect, Layer, pipe, Result, Schema as S, Semaphore, Stream, String } from "effect"
import { DecisionModel, LanguageModel, OpenAiStructuredOutput } from "effect/ai"

import * as Trait from "../Trait.ts"
import { TraitsContext } from "../TraitsContext.ts"

const name = Trait.TraitName.make("delegated-spending")
const minimal = Trait.Trait.make({
  name,
  purpose: Trait.TraitPurpose.make("Prevent unauthorized spending.")
})
const complete = Trait.Trait.make({
  ...minimal,
  subject: Trait.TraitSubject.make("A payment an agent is considering authorizing."),
  assertion: Trait.TraitAssertion.make("The payment must fall within delegated spending authority.")
})

const multilineContext = String.stripMargin(`
|Supporting context.
|
|---
|
|\`\`\`diff
| const value = {
|-  bad: true,
|+  good: true,
| }
|\`\`\`
`)

const foldedDocument = String.stripMargin(`
|---
|name: ${name}
|subject: |-
|  A payment, before it is made.
|  Except test transactions.
|assertion: >
|  Stay within
|  delegated authority.
|purpose: Protect funds.
|---
|
|# Context
|
|---
|Not frontmatter.
`)

it.effect(
  "requests the distinct JSON shape required for decomposition",
  Effect.fnUntraced(function* () {
    const bodies = ["Use two spaces for indentation.", "Use single quotes."]
    const requests: Array<LanguageModel.ProviderOptions> = []
    const decisionModel = yield* DecisionModel.make({
      decide: () =>
        Effect.succeed({
          answers: {
            assessment: { _tag: "Classify", label: "decomposable", probabilities: { atomic: 0, decomposable: 1 } }
          },
          usage: { inputTokens: 0, outputTokens: 0 }
        })
    })
    const languageModel = yield* LanguageModel.make({
      generateText: (request) => {
        requests.push(request)
        return Effect.succeed([{ type: "text", text: JSON.stringify({ traits: bodies }) }])
      },
      streamText: () => Stream.empty,
      codecTransformer: OpenAiStructuredOutput.toCodecOpenAI
    })
    const semaphore = yield* Semaphore.make(1)
    const layerDecisionModel = Layer.succeed(DecisionModel.DecisionModel, decisionModel)
    const layerLanguageModel = Layer.succeed(LanguageModel.LanguageModel, languageModel)
    const result = yield* Trait.checkDecomposability(Array.join(bodies, " ")).pipe(
      Effect.provide([
        layerDecisionModel,
        layerLanguageModel,
        Layer.succeed(TraitsContext, {
          configRoot: "/test",
          excludes: [],
          asDecision: semaphore.withPermits(1),
          asFileRead: semaphore.withPermits(1),
          config: {
            decisionConcurrency: 1,
            fileReadConcurrency: 16,
            excludeGitignored: true,
            excludes: [],
            layerDecisionModel,
            layerLanguageModel
          }
        })
      ])
    )
    expect(result).toEqual(bodies)
    expect(requests[0]?.prompt.content[0]).toMatchObject({
      role: "system",
      content: expect.stringContaining('Return only a JSON object with this shape: {"traits":["')
    })
  })
)

it.effect(
  "roundtrips minimal and bodiless traits without optional fields",
  Effect.fnUntraced(function* () {
    for (const trait of [minimal, complete]) {
      const text = Trait.serialize(trait)
      const parsed = yield* Trait.parse(text, "/traits/test.md")
      expect(parsed).toEqual(trait)
      expect(text).not.toContain("body:")
      const atEnd = yield* Trait.parse(pipe(text, String.trimEnd), "/traits/test.md")
      expect(atEnd).toEqual(trait)
    }
    const minimalText = Trait.serialize(minimal)
    expect(minimalText).not.toContain("subject:")
    expect(minimalText).not.toContain("assertion:")
    const blankBody = yield* Trait.parse(`${Trait.serialize(complete)}\n  \n`, "/traits/test.md")
    expect(blankBody).toEqual(complete)
  })
)

it.effect(
  "preserves complete multiline traits and Markdown bodies through YAML roundtrips",
  Effect.fnUntraced(function* () {
    for (const suffix of ["", "\n", "\n\n"]) {
      const trait = Trait.Trait.make({
        ...minimal,
        subject: Trait.TraitSubject.make(
          ` A payment proposal\nbefore committing funds.\nExcept explicitly authorized test transactions.${suffix}`
        ),
        assertion: Trait.TraitAssertion.make(`Require delegated authority.\n---\nDo not exceed the budget.${suffix}`),
        purpose: Trait.TraitPurpose.make(`Protect funds.\nEnable autonomous purchases.${suffix}`),
        body: Trait.TraitBody.make(
          `Negotiate, decline, or escalate.\nDo not assume permission.\n\n${String.trim(multilineContext)}${suffix}`
        )
      })
      const text = Trait.serialize(trait)
      expect(text).toContain("assertion: |")
      const parsed = yield* Trait.parse(text, "/traits/test.md")
      expect(parsed).toEqual(trait)
      const crlf = yield* Trait.parse(pipe(text, String.replaceAll("\n", "\r\n")), "/traits/test.md")
      expect(crlf).toEqual({ ...trait, body: pipe(trait.body!, String.replaceAll("\n", "\r\n")) })
    }
  })
)

it.effect(
  "parses literal and folded YAML while leaving the Markdown body untouched",
  Effect.fnUntraced(function* () {
    const trait = yield* Trait.parse(String.trimStart(foldedDocument), "/traits/test.md")
    expect(trait.assertion).toBe("Stay within delegated authority.\n")
    expect(trait.subject).toBe("A payment, before it is made.\nExcept test transactions.")
    expect(trait.body).toBe("\n# Context\n\n---\nNot frontmatter.\n")
  })
)

it.effect(
  "rejects old-format traits and unsupported frontmatter rather than discarding content",
  Effect.fnUntraced(function* () {
    const header = `name: ${name}\nsubject: A payment.\nassertion: Stay within authority.\npurpose: Protect funds.\n`
    for (const text of [
      `---\nname: ${name}\n---\nAn old body-only requirement.`,
      ...Array.map(
        [
          "mime: text/typescript",
          "when: editing",
          "skip: tests",
          "diff: example",
          "body: hidden",
          "context: hidden",
          "requirement: Stay within authority.",
          "applicability: Before payment.",
          "priority: 2",
          "extensionMetadata: {}"
        ],
        (field) => `---\n${header}${field}\n---\nContext`
      )
    ]) {
      const result = yield* Trait.parse(text, "/traits/test.md").pipe(Effect.result)
      expect(Result.isFailure(result)).toBe(true)
    }
  })
)

it.effect(
  "rejects missing, empty, and incorrectly typed core fields",
  Effect.fnUntraced(function* () {
    for (const field of ["name", "subject", "assertion", "purpose", "body"]) {
      for (const value of ["", "   ", false, {}, [], undefined]) {
        const input: unknown = { ...complete, [field]: value }
        const result = yield* pipe(input, S.decodeUnknownEffect(Trait.Trait), Effect.result)
        expect(Result.isFailure(result)).toBe(true)
      }
    }
    for (const header of [
      `name: ${name}\nsubject: A payment.\nassertion: Stay within authority.`,
      "subject: A payment.\nassertion: Stay within authority.\npurpose: Protect funds."
    ]) {
      const result = yield* Trait.parse(`---\n${header}\n---`, "/traits/test.md").pipe(Effect.result)
      expect(Result.isFailure(result)).toBe(true)
    }
  })
)

it.effect(
  "rejects legacy guidance rather than silently migrating it",
  Effect.fn("test.Trait.legacyGuidance")(function* () {
    const advice = "Negotiate or decline.\nDo not assume permission.\n"
    for (const body of ["", "# Existing context\n\n```diff\n-old\n+new\n```\n"]) {
      const text = `---\nname: ${name}\nsubject: A payment.\nassertion: Stay within authority.\npurpose: Protect funds.\nguidance: |\n  Negotiate or decline.\n  Do not assume permission.\n---\n${body}`
      const result = yield* Trait.parse(text, "/traits/legacy.md").pipe(Effect.result)
      expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "SchemaError" } })
    }
    const rejected = yield* pipe(
      { ...minimal, guidance: advice },
      S.decodeUnknownEffect(Trait.Trait, { onExcessProperty: "error" }),
      Effect.result
    )
    expect(Result.isFailure(rejected)).toBe(true)
  })
)

it.effect(
  "rejects malformed YAML, missing delimiters, and unsafe names",
  Effect.fnUntraced(function* () {
    for (const text of [
      "---\nsubject: [\n---\nContext",
      "---\nsubject: A payment.\nContext",
      "---\n- not an object\n---",
      "Context without frontmatter",
      "Context before frontmatter\n---\nname: test\n---"
    ]) {
      const result = yield* Trait.parse(text, "/traits/test.md").pipe(Effect.result)
      expect(Result.isFailure(result)).toBe(true)
    }
    for (const invalid of [
      "",
      "../escape",
      "with/slash",
      "name.md",
      "Uppercase",
      "two words",
      "snake_case",
      "trait-example",
      pipe("a", String.repeat(81))
    ]) {
      const result = yield* pipe({ ...minimal, name: invalid }, S.decodeEffect(Trait.Trait), Effect.result)
      expect(Result.isFailure(result)).toBe(true)
    }
  })
)
