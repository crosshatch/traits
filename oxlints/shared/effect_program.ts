import type { ESTree } from "vite-plus/lint/plugins"

import { type EffectModuleNames, isFunction, moduleCallName, unwrapExpression } from "./effect_modules.ts"

/** Whether a generator runs once when the program runs (`Effect.gen`) or once per call (`Effect.fn`). */
export type EffectProgramKind = "gen" | "fn"

const fnFactories: ReadonlySet<string> = new Set(["fn", "fnUntraced"])

/** The kind of Effect program `node` is the generator of, or null when it is not one. */
export function effectProgramKind(node: ESTree.Node, names: EffectModuleNames): EffectProgramKind | null {
  if (node.type !== "FunctionExpression" || !node.generator) {
    return null
  }
  const call = node.parent
  if (call?.type !== "CallExpression" || !call.arguments.includes(node)) {
    return null
  }
  const member = moduleCallName({ node: call, names, module: "Effect" })
  if (member === "gen") {
    return "gen"
  }
  const factory = member ?? moduleCallName({ node: unwrapExpression(call.callee), names, module: "Effect" })
  return factory !== null && fnFactories.has(factory) ? "fn" : null
}

/** The nearest enclosing function of `node` and its Effect program kind, or null at module level. */
export function enclosingFunction(
  node: ESTree.Node,
  names: EffectModuleNames
): { readonly node: ESTree.Node; readonly kind: EffectProgramKind | null } | null {
  let current = node.parent
  while (current !== null) {
    if (isFunction(current)) {
      return { node: current, kind: effectProgramKind(current, names) }
    }
    current = current.parent
  }
  return null
}

/** The nearest Effect program generator enclosing `node`, through any nested callbacks, or null. */
export function enclosingEffectProgram(node: ESTree.Node, names: EffectModuleNames): EffectProgramKind | null {
  let current = enclosingFunction(node, names)
  while (current !== null) {
    if (current.kind !== null) {
      return current.kind
    }
    current = enclosingFunction(current.node, names)
  }
  return null
}
