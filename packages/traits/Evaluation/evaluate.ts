import { Effect, Record, Schema as S, Stream } from "effect"

import type { Input, InputResolutionError } from "../Input/index.ts"
import type { Threshold } from "../schema/Threshold.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { ResolvedTrait, TraitResolutionError } from "../Trait/index.ts"
import type { AgentConfig } from "../TraitsConfig/index.ts"
import * as Digest from "../util/Digest.ts"
import type { Assessment } from "./Assessment.ts"
import type { Evaluation } from "./Evaluation.ts"
import * as EvaluationContext from "./EvaluationContext.ts"
import type { FileEvaluation } from "./FileEvaluation.ts"
import { IncompleteReason } from "./IncompleteReason.ts"
import { makeExclusionCheck } from "./makeExclusionCheck.ts"
import { TraitEvaluation } from "./TraitEvaluation.ts"

const { Assessed, Incomplete } = TraitEvaluation.cases

export interface EvaluateInput {
  readonly agent: AgentConfig | undefined
  readonly budget: number | undefined
  readonly threshold: Threshold | undefined
  /** A previous assessment of this trait against this file, if one is still current. It is reused as is. */
  readonly cached: (path: WorkspacePath, digest: Digest.Digest, trait: ResolvedTrait) => Assessment | undefined
  readonly traits: Stream.Stream<ResolvedTrait, TraitResolutionError>
  readonly inputs: Stream.Stream<Input, InputResolutionError>
}

export const evaluate = Effect.fn("Evaluation.evaluate")(
  function* ({ cached, traits, inputs }: EvaluateInput) {
    const selected = yield* Stream.runCollect(traits)
    const assessable: Array<{
      readonly resolved: ResolvedTrait
      readonly exclusion: ReturnType<typeof makeExclusionCheck>
    }> = []
    for (const resolved of selected) {
      // A trait without an assertion only offers guidance, so there is nothing to assess.
      if (resolved.trait.assertion !== undefined) {
        assessable.push({ resolved, exclusion: makeExclusionCheck(resolved.trait) })
      }
    }
    const files = new Map<string, FileEvaluation>()
    yield* Stream.runForEach(
      inputs,
      Effect.fnUntraced(function* (input) {
        const digest = yield* Digest.digest(S.String)(input.content)
        const outcomes = new Map<string, TraitEvaluation>()
        for (const { resolved, exclusion } of assessable) {
          const excluded = exclusion(input)
          if (excluded !== undefined) {
            outcomes.set(resolved.trait.name, excluded)
            continue
          }
          const assessment = cached(input.path, digest, resolved)
          outcomes.set(
            resolved.trait.name,
            assessment === undefined
              ? // Pending the segment and model assessment implementation.
                Incomplete.make({ reason: IncompleteReason.cases.ModelUnavailable.make({}) })
              : Assessed.make({ assessment })
          )
        }
        if (outcomes.size > 0) {
          files.set(input.path, { digest, traits: Record.fromEntries(outcomes) })
        }
      })
    )
    return { traits: selected, files: Record.fromEntries(files) } satisfies Evaluation
  },
  (effect, input) => Effect.provide(effect, EvaluationContext.layer(input))
)
