import { Array, Option, Predicate, Record } from "effect"
import type { ESTree } from "vite-plus/lint/plugins"

type VisitorKeys = Readonly<Record<string, readonly string[]>>

function isNode(value: unknown): value is ESTree.Node {
  return Predicate.hasProperty(value, "type") && Predicate.isString(value.type)
}

function collectInferTypeParameterNames({
  node,
  visitorKeys,
  names
}: {
  readonly node: ESTree.Node
  readonly visitorKeys: VisitorKeys
  readonly names: Set<string>
}): void {
  if (node.type === "TSInferType") {
    names.add(node.typeParameter.name.name)
  }
  const record: Record.ReadonlyRecord<string, unknown> = { ...node }
  for (const key of visitorKeys[node.type] ?? []) {
    const value = Option.getOrUndefined(Record.get(record, key))
    if (isNode(value)) {
      collectInferTypeParameterNames({ node: value, visitorKeys, names })
      continue
    }
    if (!Array.isArray(value)) {
      continue
    }
    for (const child of value) {
      if (isNode(child)) {
        collectInferTypeParameterNames({ node: child, visitorKeys, names })
      }
    }
  }
}

/** Collect type binders that are in scope at a node and can shadow module aliases. */
export function lexicalTypeParameterNames(node: ESTree.Node, visitorKeys: VisitorKeys): ReadonlySet<string> {
  const names = new Set<string>()
  let descendant: ESTree.Node = node
  let current: ESTree.Node | null = node
  while (current !== null && current.type !== "Program") {
    if ("typeParameters" in current) {
      for (const parameter of current.typeParameters?.params ?? []) {
        names.add(parameter.name.name)
      }
    }
    if (current.type === "TSMappedType" && (descendant === current.nameType || descendant === current.typeAnnotation)) {
      names.add(current.key.name)
    }
    if (current.type === "TSConditionalType" && descendant === current.trueType) {
      collectInferTypeParameterNames({ node: current.extendsType, visitorKeys, names })
    }
    descendant = current
    current = current.parent
  }
  return names
}
