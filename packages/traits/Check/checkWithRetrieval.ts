import { Cache, Effect, Option, Scope } from "effect"

import { AssessmentStore } from "../AssessmentStore.ts"
import { InputResolver } from "../Input/index.ts"
import * as Replay from "../Retrieval/Replay.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { check } from "./check.ts"
import * as EvidenceCache from "./Compliance/EvidenceCache.ts"
import { type EvidencePolicy, EvidenceRouting, type EvidenceSession } from "./Compliance/EvidenceRouting.ts"

/** Experimental pass. Read each selected file at most once, sharing its contents between segmentation and retrieval. */
export const checkWithRetrieval = Effect.fn("Check.checkWithRetrieval")(function* (policy: EvidencePolicy) {
  const resolver = yield* InputResolver
  const { concurrency } = yield* CurrentTraitsConfig
  const paths = yield* resolver.paths
  const inputs = yield* Cache.make({ capacity: Math.max(1, paths.length), lookup: resolver.read })
  const read = (path: string) => Cache.get(inputs, path)
  const scope = yield* Effect.scope
  const snapshot = yield* Effect.cached(
    Effect.gen(function* () {
      const files = yield* Effect.forEach(
        paths,
        Effect.fnUntraced(function* (path) {
          const input = yield* Effect.option(read(path))
          return [path, Option.getOrUndefined(input)?.content] as const
        }),
        { concurrency }
      )
      return yield* Replay.make(new Map(files), policy.limits).pipe(Scope.provide(scope))
    })
  )
  const replay: EvidenceSession["replay"] = (plan) => Effect.flatMap(snapshot, (run) => run(plan))
  const open = yield* EvidenceCache.make(replay)
  return yield* check.pipe(
    // Only the per-segment replay store can validate external evidence.
    Effect.provideService(AssessmentStore, {
      lookup: () => Effect.succeed(() => undefined),
      record: () => Effect.void,
      dismiss: () => Effect.succeed([])
    }),
    Effect.provideService(EvidenceRouting, {
      open,
      required: policy.required,
      replay
    }),
    Effect.provideService(InputResolver, { paths: Effect.succeed(paths), read })
  )
}, Effect.scoped)
