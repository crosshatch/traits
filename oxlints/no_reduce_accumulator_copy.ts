import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { defineRule, type ESTree, type SourceCode, type Variable } from "vite-plus/lint/plugins"

import {
  arrayMethodTarget,
  isKnownArrayExpression,
  resolveArrayBinding,
  unwrapArrayExpression
} from "./shared/array_method.ts"

function enclosingReducer(node: ESTree.Node) {
  let parent = node.parent
  while (parent !== null) {
    if (parent.type === "FunctionDeclaration") {
      return null
    }
    if (parent.type === "ArrowFunctionExpression" || parent.type === "FunctionExpression") {
      const callback = parent
      let owner: ESTree.Node | null = callback.parent
      while (owner !== null && unwrapArrayExpression(owner) === callback) {
        owner = owner.parent
      }
      if (owner?.type !== "CallExpression") {
        return null
      }
      const method = arrayMethodTarget(owner.callee)
      const firstArgument = owner.arguments[0]
      if (
        method === null ||
        (method.name !== "reduce" && method.name !== "reduceRight") ||
        owner.arguments.length > 2 ||
        firstArgument === undefined ||
        unwrapArrayExpression(firstArgument) !== callback
      ) {
        return null
      }
      const firstParameter = callback.params[0]
      const accumulator = firstParameter?.type === "AssignmentPattern" ? firstParameter.left : firstParameter
      if (accumulator?.type !== "Identifier") {
        return null
      }
      return { callback, accumulator, initialValue: owner.arguments[1] }
    }
    parent = parent.parent
  }
  return null
}

function referencesAccumulator({
  sourceCode,
  node,
  accumulator,
  visited = new Set<Variable>()
}: {
  readonly sourceCode: SourceCode
  readonly node: ESTree.Node
  readonly accumulator: Variable
  readonly visited?: Set<Variable>
}): boolean {
  const variable = resolveArrayBinding(sourceCode, node)
  if (variable === null || visited.has(variable)) {
    return false
  }
  if (variable === accumulator) {
    return true
  }
  visited.add(variable)
  if (Array.some(variable.references, (reference) => reference.isWrite() && !reference.init)) {
    return false
  }
  for (const definition of variable.defs) {
    if (
      definition.type === "Variable" &&
      definition.node.type === "VariableDeclarator" &&
      definition.node.id.type === "Identifier" &&
      definition.node.init !== null &&
      definition.node.parent.type === "VariableDeclaration" &&
      definition.node.parent.kind === "const"
    ) {
      return referencesAccumulator({ sourceCode, node: definition.node.init, accumulator, visited })
    }
  }
  return false
}

function isGlobalCopyOwner({
  sourceCode,
  node,
  name
}: {
  readonly sourceCode: SourceCode
  readonly node: ESTree.Node
  readonly name: string
}): boolean {
  node = unwrapArrayExpression(node)
  if (node.type !== "Identifier" || node.name !== name) {
    return false
  }
  const variable = resolveArrayBinding(sourceCode, node)
  return variable === null || Array.isReadonlyArrayEmpty(variable.defs)
}

/** Reject non-spread copies of reducer accumulators; pair with oxc/no-accumulating-spread. */
export const noReduceAccumulatorCopy = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow copying growing reducer accumulators with Object.assign, Array.from, or array copy methods."
    },
    messages: {
      accumulatorCopy:
        "Do not copy the reducer accumulator on every iteration; growing copies can cause quadratic work. Mutate a fresh, locally owned accumulator and return it, or use an iterator pipeline/flatMap."
    }
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const method = arrayMethodTarget(node.callee)
        if (method === null) {
          return
        }
        const reducer = enclosingReducer(node)
        if (reducer === null) {
          return
        }
        const accumulator = Option.getOrUndefined(
          Array.findFirst(context.sourceCode.getDeclaredVariables(reducer.callback), (variable) =>
            Array.some(variable.identifiers, (identifier) => identifier.start === reducer.accumulator.start)
          )
        )
        if (accumulator === undefined) {
          return
        }
        const isAccumulator = (expression: ESTree.Node) =>
          referencesAccumulator({ sourceCode: context.sourceCode, node: expression, accumulator })
        let copiesAccumulator = false
        if (
          method.name === "assign" &&
          isGlobalCopyOwner({ sourceCode: context.sourceCode, node: method.object, name: "Object" })
        ) {
          const target = node.arguments[0]
          copiesAccumulator =
            target !== undefined &&
            unwrapArrayExpression(target).type === "ObjectExpression" &&
            Array.some(node.arguments.slice(1), isAccumulator)
        } else if (
          method.name === "from" &&
          isGlobalCopyOwner({ sourceCode: context.sourceCode, node: method.object, name: "Array" })
        ) {
          const source = node.arguments[0]
          copiesAccumulator = source !== undefined && isAccumulator(source)
        } else if (["concat", "slice", "toSpliced", "toSorted", "toReversed", "with"].includes(method.name)) {
          const initialValue = reducer.initialValue
          const arrayAccumulator =
            initialValue !== undefined && isKnownArrayExpression({ sourceCode: context.sourceCode, node: initialValue })
          copiesAccumulator = arrayAccumulator && isAccumulator(method.object)
        }
        if (copiesAccumulator) {
          context.report({ node, messageId: "accumulatorCopy" })
        }
      }
    }
  }
})
