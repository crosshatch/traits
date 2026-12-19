import { Array, Context, Layer, Struct } from "effect"

import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Report from "../Report/index.ts"
import type { DecisionModel } from "../TraitsConfig/ModelConfig.ts"
import type { Digest } from "../util/Digest.ts"

interface Entry {
  readonly finding: Report.Finding
  readonly fileDigest: Digest
  readonly traitDigest: Digest
}

export class Findings extends Context.Service<
  Findings,
  {
    readonly publish: (evaluation: Evaluation) => Report.Report | undefined
    readonly model: () => DecisionModel | undefined
    readonly resolve: (id: Report.FindingId) => Entry | undefined
    readonly expire: (ids: ReadonlyArray<Report.FindingId>) => void
  }
>()("traits/Mcp/Findings") {}

export const layer = Layer.sync(Findings, () => {
  const current = new Map<Report.FindingId, Entry>()
  let model: DecisionModel | undefined
  let nextId = 1
  const publish = (evaluation: Evaluation): Report.Report | undefined => {
    const report = Report.fromEvaluation(evaluation)
    current.clear()
    model = evaluation.model
    if (report === undefined) return
    const versions = new Map(
      Array.map(
        evaluation.traits,
        ({ trait, digest }) => [trait.name, trait.prelude === undefined ? digest : undefined] as const
      )
    )
    return Struct.evolve(report, {
      files: Array.map((file) => {
        const source = evaluation.files[file.path]
        if (source === undefined || file.violations === undefined) return file
        const violations = Array.map(file.violations, (violation) => {
          const traitDigest = versions.get(violation.trait)
          if (traitDigest === undefined || source.traits[violation.trait]?._tag !== "Assessed") return violation
          const id = Report.FindingId.make(nextId++)
          current.set(id, {
            finding: { path: file.path, violation },
            fileDigest: source.digest,
            traitDigest
          })
          return { ...violation, id }
        })
        return { ...file, violations }
      })
    })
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
