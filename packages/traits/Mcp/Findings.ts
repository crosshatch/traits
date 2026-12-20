import { Context, Effect, Layer } from "effect"

import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import { FindingIdGenerator, layer as findingIds } from "../Report/FindingIdGenerator.ts"
import * as Report from "../Report/index.ts"
import type { DecisionModel } from "../TraitsConfig/ModelConfig.ts"

export class Findings extends Context.Service<
  Findings,
  {
    readonly publish: (evaluation: Evaluation) => Effect.Effect<Report.Report | undefined>
    readonly model: () => DecisionModel | undefined
    readonly resolve: (id: Report.FindingId) => Report.PinnedFinding | "NotDismissible" | undefined
    readonly expire: (ids: ReadonlyArray<Report.FindingId>) => void
  }
>()("traits/Mcp/Findings") {}

export const layer = Layer.effect(
  Findings,
  Effect.gen(function* () {
    const nextId = yield* FindingIdGenerator
    let current = new Map<Report.FindingId, Report.PinnedFinding | "NotDismissible">()
    let model: DecisionModel | undefined
    const publish = Effect.fnUntraced(
      function* (evaluation: Evaluation) {
        const report = yield* Report.fromEvaluation(evaluation)
        model = evaluation.model
        current = Report.indexFindings(report, evaluation, "NotDismissible")
        return report
      },
      Effect.provideService(FindingIdGenerator, nextId)
    )
    return {
      publish,
      model: () => model,
      resolve: (id) => current.get(id),
      expire: (ids) => {
        for (const id of ids) current.delete(id)
      }
    }
  })
).pipe(Layer.provide(findingIds))
