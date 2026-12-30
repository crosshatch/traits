import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Graph from "effect/Graph"
import * as S from "effect/Schema"

import { Relation } from "../Comparison/index.ts"
import { Probability, WorkspacePath } from "../schema/index.ts"

/** The relations that mean two traits cannot both stay as they are. */
export type TensionRelation = typeof TensionRelation.Type
export const TensionRelation = Relation.pick(["duplicate", "contradiction", "overlap"])

/** Two traits the decision model says cannot both stay as they are. */
export type Tension = typeof Tension.Type
export const Tension = S.Struct({
  first: WorkspacePath.annotateKey({
    description: "The path of one trait file, or the path a draft would be written to."
  }),
  second: WorkspacePath.annotateKey({ description: "The path of the other." }),
  relation: TensionRelation,
  probability: Probability.annotateKey({ description: "The decision model's probability for the relation." })
}).annotate({
  identifier: "Tension",
  description: "Two traits that duplicate, contradict or overlap one another."
})

/** Whether any of the tensions has the relation given. */
export const hasRelation = (relation: TensionRelation) => (tensions: ReadonlyArray<Tension>) =>
  Array.some(tensions, (tension) => tension.relation === relation)

/** The tensions that link the same traits, directly or through others, to be resolved together. */
export type TensionGroup = typeof TensionGroup.Type
export const TensionGroup = S.Struct({ traits: S.Array(WorkspacePath), tensions: S.Array(Tension) })

export const groups = (tensions: ReadonlyArray<Tension>): ReadonlyArray<TensionGroup> => {
  const nodes = new Map<WorkspacePath, Graph.NodeIndex>()
  const graph = Graph.undirected<WorkspacePath, undefined>((mutable) => {
    const node = (path: WorkspacePath) => {
      const known = nodes.get(path)
      if (known !== undefined) {
        return known
      }
      const added = Graph.addNode(mutable, path)
      nodes.set(path, added)
      return added
    }
    for (const { first, second } of tensions) {
      Graph.addEdge(mutable, node(first), node(second), undefined)
    }
  })
  return pipe(
    Graph.connectedComponents(graph),
    Array.map((component) => {
      const traits = Array.getSomes(Array.map(component, (index) => Graph.getNode(graph, index)))
      const members = new Set(traits)
      return { traits, tensions: Array.filter(tensions, (tension) => members.has(tension.first)) }
    })
  )
}
