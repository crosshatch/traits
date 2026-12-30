import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type { ESTree } from "vite-plus/lint/plugins"

type VisitorKeys = Readonly<Record<string, readonly string[]>>

function isNode(value: unknown): value is ESTree.Node {
  return Predicate.hasProperty(value, "type") && Predicate.isString(value.type)
}

/** Collect type binders that are in scope at a node and can shadow module aliases. */
export function lexicalTypeParameterNames(node: ESTree.Node, visitorKeys: VisitorKeys): ReadonlySet<string> {
  const names = new Set<string>()
  const collectInferTypeParameterNames = (inferring: ESTree.Node): void => {
    if (inferring.type === "TSInferType") {
      names.add(inferring.typeParameter.name.name)
    }
    const record: Record.ReadonlyRecord<string, unknown> = { ...inferring }
    for (const key of visitorKeys[inferring.type] ?? []) {
      const value = Option.getOrUndefined(Record.get(record, key))
      if (isNode(value)) {
        collectInferTypeParameterNames(value)
        continue
      }
      if (!Array.isArray(value)) {
        continue
      }
      for (const child of value) {
        if (isNode(child)) {
          collectInferTypeParameterNames(child)
        }
      }
    }
  }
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
      collectInferTypeParameterNames(current.extendsType)
    }
    descendant = current
    current = current.parent
  }
  return names
}
