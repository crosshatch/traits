import { Context, Layer } from "effect"

import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Report from "../Report/index.ts"
import type { DecisionModel } from "../TraitsConfig/ModelConfig.ts"

export class Findings extends Context.Service<
  Findings,
  {
    readonly publish: (evaluation: Evaluation) => Report.Report | undefined
    readonly model: () => DecisionModel | undefined
    readonly resolve: (id: Report.FindingId) => Report.PinnedFinding | undefined
    readonly expire: (ids: ReadonlyArray<Report.FindingId>) => void
  }
>()("traits/Mcp/Findings") {}

export const layer = Layer.sync(Findings, () => {
  let current = new Map<Report.FindingId, Report.PinnedFinding>()
  let model: DecisionModel | undefined
  let nextId = 1
  const publish = (evaluation: Evaluation): Report.Report | undefined => {
    const report = Report.fromEvaluation(evaluation)
    model = evaluation.model
    if (report === undefined) {
      current.clear()
      return
    }
    const numbered = Report.withFindingIds(report, evaluation, nextId)
    current = numbered.byId
    nextId = numbered.nextId
    return numbered.report
  }
  return {
    publish,
    model: () => model,
    resolve: (id) => current.get(id),
    expire: (ids) => {
      for (const id of ids) current.delete(id)
    }
  }
})
