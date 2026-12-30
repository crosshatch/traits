import { pipe } from "effect/Function"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"
import type { ESTree } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./effect_modules.ts"

const keyName = (key: ESTree.Node, computed: boolean): string | null => {
  if (computed) {
    return null
  }
  if (key.type === "Identifier") {
    return key.name
  }
  return key.type === "Literal" && Predicate.isString(key.value) ? key.value : null
}

const baseName = (expression: ESTree.Expression): string | null => {
  if (expression.type === "Identifier") {
    return expression.name
  }
  if (expression.type === "MemberExpression" && !expression.computed && expression.property.type === "Identifier") {
    return expression.property.name
  }
  return null
}

/**
 * The keys of the payload field with the given name that a class declares when its base ends in `Error` or `ErrorClass`:
 * those of the fields object, as in `S.TaggedErrorClass<X>()("X", { ... })`, and of the type argument, as in
 * `Data.TaggedError("X")<{ ... }>`.
 */
export function errorClassFieldKeys(node: ESTree.Class, name: string): ReadonlyArray<ESTree.Node> {
  if (node.superClass === null) {
    return []
  }
  const keys: Array<ESTree.Node> = []
  let current = unwrapExpression(node.superClass)
  while (current.type === "CallExpression") {
    for (const argument of current.arguments) {
      if (argument.type !== "ObjectExpression") {
        continue
      }
      for (const property of argument.properties) {
        if (property.type === "Property" && keyName(property.key, property.computed) === name) {
          keys.push(property.key)
        }
      }
    }
    current = unwrapExpression(current.callee)
  }
  const base = baseName(current)
  if (base === null || !(pipe(base, String.endsWith("Error")) || pipe(base, String.endsWith("ErrorClass")))) {
    return []
  }
  for (const parameter of node.superTypeArguments?.params ?? []) {
    if (parameter.type !== "TSTypeLiteral") {
      continue
    }
    for (const member of parameter.members) {
      if (member.type === "TSPropertySignature" && keyName(member.key, member.computed) === name) {
        keys.push(member.key)
      }
    }
  }
  return keys
}
