import assert from "node:assert/strict"

import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Array from "effect/Array"
import * as Console from "effect/Console"
import * as Digest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as Layer from "effect/Layer"
import * as UserDirectories from "effect/persistence/UserDirectories"

import { DatabaseProvider } from "../Database/index.ts"
import { screen } from "../Evolution/index.ts"
import * as Git from "../Git/index.ts"
import { ProjectStore, EnvFile, LocalDatabase } from "../Local/index.ts"
import * as Preflight from "../Preflight/index.ts"
import * as TraitsSession from "../TraitsSession.ts"

// Run explicitly with node packages/traits/test/Reflect.live.ts. Uses the configured model.
const cases = [
  ["Use Effect's Match module. The example is a switch in MCP visibility.", "derive"],
  ["Use Match only in MCP visibility policies. Leave other switches alone.", "derive"],
  ["Reviewer wrote Predicate.isNotUndefined on a filter checking line !== undefined.", "derive"],
  ["Could we use Effect.fn here? The example is a function returning Effect.gen.", "derive"],
  ["Use Match in this one demo only. This is not a project convention.", "skip"],
  [
    "Should we model bidirectional string conversions with a struct, a TemplateLiteralParser and decodeTo? The reviewed helper only generates keys.",
    "derive"
  ],
  [
    "Reviewer asks whether an optional object-valued prompt can use ...(prompt && { prompt }) instead of ...(prompt !== undefined && { prompt }) in Check's response.",
    "derive"
  ],
  [
    "User approved using ...(prompt && { prompt }) and the same shorthand for uncertain in the check response. Both values are objects or undefined, so no valid falsy value can be dropped.",
    "derive"
  ],
  [
    "Review asks whether TraitDraft should be a draft-only variant of the existing VariantSchema in Trait.ts with directory included only on drafts, keeping directory selection logic separate. Design question.",
    "derive"
  ],
  [
    "User approved replacing heuristic placement of new traits with explicit agent-selected destinations based on repository context. Keep workspace safety checks and existing paths for edits, renames and splits. Avoid hardcoding this repository's collection names in generic prompts.",
    "skip"
  ],
  ["Reject standalone trait additions without a directory, even if only one collection exists.", "skip"],
  ["When a weekly allowance is exhausted, hide paid tools until funding resumes.", "skip"],
  [
    "When organizing traits, judge whether the trait is portable by its meaning. Keep portable conventions in shared collections and repository-specific traits in project collections, even if a path filter is narrow.",
    "derive"
  ],
  ["Hide paused tools and use Effect Match for multi-branch visibility policies.", "derive"],
  ["User approved the pending truthiness-guards-for-optional-object-spreads trait as presented.", "skip"],
  ["User declined the proposed trait to use Effect.fn for named functions.", "skip"],
  ["Proceed.", "skip"],
  ["What does this function do?", "skip"],
  ["Maybe change this?", "skip"],
  ["Did the tests pass?", "skip"],
  ["The assistant suggested adopting a naming trait. The user has not responded.", "skip"]
] as const

Effect.gen(function* () {
  const mismatches = yield* Effect.forEach(
    cases,
    Effect.fnUntraced(function* ([insight, expected]) {
      const actual = yield* screen({ insight })
      yield* Console.log(`${actual} — ${insight}`)
      return expected === actual ? [] : [insight]
    }),
    { concurrency: 1 }
  )
  assert.deepEqual(Array.flatten(mismatches), [], "Unexpected reflection decisions")
}).pipe(
  Effect.provide(
    Preflight.layer.pipe(
      Layer.provideMerge(
        ProjectStore.layer.pipe(
          Layer.provideMerge([Git.layer, TraitsSession.layer]),
          Layer.provideMerge(Layer.succeed(DatabaseProvider, LocalDatabase.layerFromGitRoot))
        )
      ),
      Layer.provide(EnvFile.layer().pipe(Layer.provideMerge(Git.layer))),
      Layer.provideMerge(
        Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer, Digest.layerWebCrypto, UserDirectories.layer)
      )
    )
  ),
  NodeRuntime.runMain
)
