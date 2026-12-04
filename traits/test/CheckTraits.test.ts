import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Path, Stream, String } from "effect"
import { LanguageModel, OpenAiStructuredOutput } from "effect/ai"
import { Digest } from "effect/crypto"
import { FetchHttpClient } from "effect/http"

import * as CheckReport from "../CheckReport.ts"
import { ProjectPaths } from "../ProjectPaths.ts"
import * as CheckTraits from "../toolkit/CheckTraits.ts"
import * as Trait from "../Trait.ts"
import * as TraitsConfig from "../TraitsConfig.ts"
import { TraitStore } from "../TraitStore.ts"

const effectUrl = new URL("../../node_modules/effect/dist/index.js", import.meta.url).href
const aiUrl = new URL("../../node_modules/effect/dist/ai/index.js", import.meta.url).href

const trait = Trait.Trait.make({
  name: Trait.TraitName.make("flag-everything"),
  subject: Trait.TraitSubject.make("Any source file."),
  assertion: Trait.TraitAssertion.make("Flag every file."),
  purpose: Trait.TraitPurpose.make("Make every checked file appear in the report.")
})

it.effect(
  "applies built-in and configured excludes to relative and absolute include patterns",
  Effect.fn("test.CheckTraits.excludes")(
    function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs
        .makeTempDirectoryScoped({ prefix: "traits-check-excludes-" })
        .pipe(Effect.flatMap(fs.realPath))
      const files = ["kept.ts", "relative/a.ts", "absolute/a.ts", ".git/a.ts", ".worktrees/branch/a.ts"]
      for (const file of files) {
        yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true })
        yield* fs.writeFileString(path.join(root, file), "const value = 1\n")
      }
      yield* fs.writeFileString(
        path.join(root, "traits.ts"),
        String.stripMargin(`
        |import { Effect, Layer, Record } from ${JSON.stringify(effectUrl)};
        |import { DecisionModel } from ${JSON.stringify(aiUrl)};
        |export default {
        |  excludeGitignored: false,
        |  excludes: ["relative", ${JSON.stringify(path.join(root, "absolute", "**"))}],
        |  layerDecisionModel: Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({
        |    decide: (options) => Effect.succeed({
        |      answers: Record.map(options.decisions, () => ({
        |        _tag: "Classify", label: "violation",
        |        probabilities: { compliant: 0, violation: 1, "not-applicable": 0, inconclusive: 0 }
        |      })),
        |      usage: { inputTokens: undefined, outputTokens: undefined }
        |    })
        |  })),
        |  layerLanguageModel: Layer.empty
        |};
        `)
      )
      const cwd = process.cwd()
      yield* Effect.acquireRelease(
        Effect.sync(() => process.chdir(root)),
        () => Effect.sync(() => process.chdir(cwd))
      )
      const check = Effect.fnUntraced(
        function* (include: ReadonlyArray<string>) {
          const toolkit = yield* CheckTraits.toolkit
          const stream = yield* toolkit.handle("check_traits", { include, userMessages: [] })
          const [result] = yield* Stream.runCollect(stream)
          expect(result?.isFailure).toBe(false)
          return Array.map((result!.result as CheckReport.CheckReport).files, (file) => file.path)
        },
        Effect.provide(
          CheckTraits.layer.pipe(
            Layer.provideMerge(TraitsConfig.layer),
            Layer.provideMerge(Layer.succeed(ProjectPaths, { projectRoot: root, traitsDirectory: root })),
            Layer.provideMerge(
              Layer.succeed(TraitStore, { ls: Effect.succeed([trait]) } as unknown as TraitStore["Service"])
            )
          )
        )
      )
      const relative = yield* check(files)
      const absolute = yield* check(Array.map(files, (file) => path.join(root, file)))
      expect(relative).toEqual([path.join(root, "kept.ts")])
      expect(absolute).toEqual([path.join(root, "kept.ts")])
    },
    Effect.provide([NodeServices.layer, Digest.layerWebCrypto, FetchHttpClient.layer])
  )
)

it.effect(
  "drafts capture candidates from user messages, targets stored names, caches drafts, and degrades on failure",
  Effect.fn("test.CheckTraits.captureCandidates")(
    function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs
        .makeTempDirectoryScoped({ prefix: "traits-check-capture-" })
        .pipe(Effect.flatMap(fs.realPath))
      yield* fs.writeFileString(
        path.join(root, "traits.ts"),
        String.stripMargin(`
        |import { Effect, Layer } from ${JSON.stringify(effectUrl)};
        |import { DecisionModel } from ${JSON.stringify(aiUrl)};
        |export default {
        |  excludeGitignored: false,
        |  layerDecisionModel: Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({
        |    decide: () => Effect.die("unused")
        |  })),
        |  layerLanguageModel: Layer.empty
        |};
        `)
      )
      const cwd = process.cwd()
      yield* Effect.acquireRelease(
        Effect.sync(() => process.chdir(root)),
        () => Effect.sync(() => process.chdir(cwd))
      )
      const update = Trait.Trait.make({ ...trait, assertion: Trait.TraitAssertion.make("Flag every changed file.") })
      const created = Trait.Trait.make({
        name: Trait.TraitName.make("type-above-schema"),
        subject: Trait.TraitSubject.make("Modules exporting a schema and its same-named static type."),
        assertion: Trait.TraitAssertion.make("Declare the type directly above the schema without a blank line."),
        purpose: Trait.TraitPurpose.make("Keep the pair visually grouped.")
      })
      const control = { fail: false }
      const requests: Array<LanguageModel.ProviderOptions> = []
      const languageModel = yield* LanguageModel.make({
        generateText: (request) => {
          requests.push(request)
          return control.fail
            ? Effect.die("model adapter failed")
            : Effect.succeed([
                {
                  type: "text",
                  text: JSON.stringify({
                    candidates: [
                      { evidence: "flag changed files", proposedTrait: update },
                      { evidence: "type right above the schema", proposedTrait: created }
                    ]
                  })
                }
              ])
        },
        streamText: () => Stream.empty,
        codecTransformer: OpenAiStructuredOutput.toCodecOpenAI
      })
      const snapshot = { traits: [{ trait, version: "v1" }], version: "store-v1" }
      // The server builds the tool layer once, so drafts are cached across calls.
      const context = yield* Layer.build(
        CheckTraits.layer.pipe(
          Layer.provideMerge(TraitsConfig.layer),
          Layer.provideMerge(Layer.succeed(ProjectPaths, { projectRoot: root, traitsDirectory: root })),
          Layer.provideMerge(
            Layer.succeed(TraitStore, {
              ls: Effect.succeed([trait]),
              snapshot: Effect.succeed(snapshot)
            } as unknown as TraitStore["Service"])
          )
        )
      )
      const check = Effect.fnUntraced(
        function* (userMessages: ReadonlyArray<string>) {
          const toolkit = yield* CheckTraits.toolkit
          const stream = yield* toolkit.handle("check_traits", { include: [], userMessages })
          const [result] = yield* Stream.runCollect(stream)
          expect(result?.isFailure).toBe(false)
          return result!.result as CheckReport.CheckReport
        },
        Effect.provide(context),
        Effect.provideService(LanguageModel.LanguageModel, languageModel)
      )
      const messages = ["Flag changed files.", "Put the type right above the schema."]

      const blank = yield* check(["  "])
      expect(blank.captureCandidates).toEqual([])
      expect(blank.instructions).toContain("No capture candidates were drafted")
      expect(requests).toEqual([])

      const drafted = yield* check(messages)
      expect(drafted.captureCandidates).toEqual([
        { evidence: "flag changed files", proposedTrait: update, existingTrait: trait.name },
        { evidence: "type right above the schema", proposedTrait: created }
      ])
      expect(drafted.instructions).toContain("call derive_trait for each of the 2 captureCandidates")
      expect(drafted.instructions).toContain(".agents/traits/<existingTrait>.md")
      expect(requests).toHaveLength(1)
      expect(JSON.stringify(requests[0]?.prompt)).toContain("Put the type right above the schema.")

      const cached = yield* check(messages)
      expect(cached.captureCandidates).toEqual(drafted.captureCandidates)
      expect(requests).toHaveLength(1)

      control.fail = true
      snapshot.version = "store-v2"
      const failed = yield* check(messages)
      expect(failed.captureCandidates).toEqual([])
      expect(failed.instructions).toContain("Drafting capture candidates failed")
      expect(failed.instructions).toContain("model adapter failed")
    },
    Effect.provide([NodeServices.layer, Digest.layerWebCrypto, FetchHttpClient.layer])
  )
)
