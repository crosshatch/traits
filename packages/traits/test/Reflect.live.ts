import assert from "node:assert/strict"

import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Console, Effect, Layer } from "effect"
import { Digest } from "effect/crypto"
import { FetchHttpClient } from "effect/http"

import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as Cli from "../Cli/Cli.ts"
import * as EnvFile from "../Cli/EnvFile.ts"
import { screen } from "../Evolution/screen.ts"
import * as Preflight from "../Preflight/index.ts"

// Run explicitly with node packages/traits/test/Reflect.live.ts. Uses the configured model and allowance.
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
    "Reviewer asks whether an optional object-valued prompt can use ...(prompt && { prompt }) instead of ...(prompt !== undefined && { prompt }) in Evaluate's response.",
    "derive"
  ],
  [
    "User approved using ...(prompt && { prompt }) and the same shorthand for inconclusive in the evaluation response. Both values are objects or undefined, so no valid falsy value can be dropped.",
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
    "When organizing traits, judge whether the rule is portable by its meaning. Keep portable conventions in shared collections and repository-specific rules in project collections, even if a path filter is narrow.",
    "derive"
  ],
  ["Hide paused tools and use Effect Match for multi-branch visibility policies.", "derive"],
  ["User approved the pending truthiness-guards-for-optional-object-spreads trait as presented.", "skip"],
  ["User declined the proposed trait to use Effect.fn for named functions.", "skip"],
  ["Proceed.", "skip"],
  ["What does this function do?", "skip"],
  ["Maybe change this?", "skip"],
  ["Did the tests pass?", "skip"],
  ["The assistant suggested adopting a naming rule. The user has not responded.", "skip"]
] as const

Effect.gen(function* () {
  const allowance = yield* AllowanceStore.AllowanceStore
  const balance = yield* allowance.status
  assert.ok(!balance.paused && balance.available !== 0, "Reflection is paused.")
  const failures: Array<string> = []
  for (const [insight, expected] of cases) {
    const actual = yield* screen({ insight })
    yield* Console.log(`${actual} — ${insight}`)
    if (expected !== actual) failures.push(insight)
  }
  assert.deepEqual(failures, [], "Unexpected reflection decisions")
}).pipe(
  Effect.provide(
    Layer.mergeAll(Preflight.layer, AllowanceStore.layer).pipe(
      Layer.provide(EnvFile.layer()),
      Layer.provideMerge(Cli.layer),
      Layer.provideMerge(Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer, Digest.layerWebCrypto))
    )
  ),
  NodeRuntime.runMain
)
