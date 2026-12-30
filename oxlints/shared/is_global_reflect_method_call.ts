import * as Array from "effect/Array"
import type { ESTree, SourceCode } from "vite-plus/lint/plugins"

import { resolveVariable } from "./resolve_variable.ts"

function isGlobalReflect(sourceCode: SourceCode, expression: ESTree.Expression): boolean {
  if (expression.type !== "Identifier" || expression.name !== "Reflect") {
    return false
  }
  if (sourceCode.isGlobalReference(expression)) {
    return true
  }
  const variable = resolveVariable(sourceCode, expression)
  return variable === null || Array.isReadonlyArrayEmpty(variable.defs)
}

/** Reports whether a call target names one method on the global Reflect object. */
export function isGlobalReflectMethodCall({
  sourceCode,
  callee,
  methodName
}: {
  readonly sourceCode: SourceCode
  readonly callee: ESTree.Expression
  readonly methodName: string
}): boolean {
  if (!("property" in callee) || !("object" in callee) || !("computed" in callee)) {
    return false
  }
  if (!isGlobalReflect(sourceCode, callee.object)) {
    return false
  }
  const property = callee.property
  return callee.computed
    ? property.type === "Literal" && property.value === methodName
    : property.type === "Identifier" && property.name === methodName
}
