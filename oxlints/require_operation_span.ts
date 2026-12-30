import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree, type SourceCode } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  contains,
  isFunction,
  isTestFile,
  makeGenerator,
  moduleCallName,
  moduleMemberName,
  ownReturns,
  pipeReceiver,
  resolveInitializer,
  returnedExpressions,
  serviceClass,
  serviceMakes,
  unwrapExpression,
  type EffectModuleNames,
  type FunctionNode
} from "./shared/effect_modules.ts"

/** `Effect.fn("name")`, with a literal span name. */
function isNamedEffectFn(node: ESTree.Node, names: EffectModuleNames): boolean {
  if (moduleCallName({ node, names, module: "Effect" }) !== "fn" || node.type !== "CallExpression") {
    return false
  }
  const [name] = node.arguments
  return (name?.type === "Literal" && Predicate.isString(name.value)) || name?.type === "TemplateLiteral"
}

const isSpanCall = (node: ESTree.Node, names: EffectModuleNames): boolean =>
  isNamedEffectFn(node, names) || moduleCallName({ node, names, module: "Effect" }) === "withSpan"

/** Whether `node` names a span itself, or calls a local function that does. */
function hasSpan({
  node,
  names,
  sourceCode
}: {
  readonly node: ESTree.Node
  readonly names: EffectModuleNames
  readonly sourceCode: SourceCode
}): boolean {
  return contains(node, (current) => {
    if (isSpanCall(current, names)) {
      return true
    }
    if (current.type !== "CallExpression") {
      return false
    }
    const callee = unwrapExpression(current.callee)
    if (callee.type !== "Identifier") {
      return false
    }
    const initializer = resolveInitializer(sourceCode, callee)
    return initializer !== null && contains(initializer, (inner) => isSpanCall(inner, names))
  })
}

/** Whether an expression evaluates to an Effect: an `Effect.*` call, or a pipe with an `Effect.*` step. */
function isEffectCall(node: ESTree.Node, names: EffectModuleNames): boolean {
  let expression = unwrapExpression(node)
  let receiver = pipeReceiver(expression)
  while (receiver !== null) {
    if (
      expression.type === "CallExpression" &&
      Array.some(
        expression.arguments,
        (step) =>
          moduleCallName({ node: unwrapExpression(step), names, module: "Effect" }) !== null ||
          moduleMemberName({ node: unwrapExpression(step), names, module: "Effect" }) !== null
      )
    ) {
      return true
    }
    expression = receiver
    receiver = pipeReceiver(expression)
  }
  if (expression.type !== "CallExpression") {
    return false
  }
  const callee = unwrapExpression(expression.callee)
  if (moduleCallName({ node: expression, names, module: "Effect" }) !== null) {
    return true
  }
  // `Effect.fn("name")(function* () {})` is a call of a call.
  return callee.type === "CallExpression" && moduleCallName({ node: callee, names, module: "Effect" }) !== null
}

/** Whether a function evidently returns an Effect; plain helpers a service exposes are not operations. */
const returnsEffect = (fn: FunctionNode, names: EffectModuleNames): boolean =>
  Array.some(returnedExpressions(fn), (returned) => isEffectCall(returned, names))

const isOperation = (node: ESTree.Node, names: EffectModuleNames): boolean =>
  isFunction(node) ? returnsEffect(node, names) : isEffectCall(node, names)

/** The operation an object property holds, resolving a same-file identifier one level, or null. */
function operationOf({
  value,
  names,
  sourceCode
}: {
  readonly value: ESTree.Node
  readonly names: EffectModuleNames
  readonly sourceCode: SourceCode
}): ESTree.Node | null {
  const expression = unwrapExpression(value)
  if (isOperation(expression, names)) {
    return expression
  }
  if (expression.type !== "Identifier") {
    return null
  }
  const initializer = resolveInitializer(sourceCode, expression)
  if (initializer === null) {
    return null
  }
  const resolved = unwrapExpression(initializer)
  return isOperation(resolved, names) ? resolved : null
}

/** The object literal returned at the top level of a make generator, directly or through `X.of({...})`. */
function returnedObjects(generator: ESTree.Function, sourceCode: SourceCode): readonly ESTree.ObjectExpression[] {
  if (generator.body === null) {
    return []
  }
  const objects: ESTree.ObjectExpression[] = []
  for (const statement of ownReturns(generator.body)) {
    if (statement.argument === null) {
      continue
    }
    let expression = unwrapExpression(statement.argument)
    if (expression.type === "CallExpression") {
      const callee = unwrapExpression(expression.callee)
      const [argument] = expression.arguments
      if (
        callee.type === "MemberExpression" &&
        !callee.computed &&
        callee.property.type === "Identifier" &&
        callee.property.name === "of" &&
        argument !== undefined &&
        argument.type !== "SpreadElement"
      ) {
        expression = unwrapExpression(argument)
      }
    }
    if (expression.type === "Identifier") {
      const initializer = resolveInitializer(sourceCode, expression)
      if (initializer !== null && initializer.type !== "FunctionDeclaration") {
        expression = unwrapExpression(initializer)
      }
    }
    if (expression.type === "ObjectExpression") {
      objects.push(expression)
    }
  }
  return objects
}

/** Require every operation a service's make returns to be named with a span. */
export const requireOperationSpan = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        'Require each operation returned by a Context.Service make to be traced with Effect.fn("name") or Effect.withSpan.'
    },
    messages: {
      missingSpan:
        'Operation "{{operation}}" of service "{{service}}" has no span. Define it with `Effect.fn("{{service}}.{{operation}}")(function* (input) { ... })`, or end its pipe with `Effect.withSpan("{{service}}.{{operation}}", { attributes: { ... } })`.'
    }
  },
  create(context) {
    if (isTestFile(context.filename)) {
      return {}
    }
    const names = collectEffectModuleNames(context.sourceCode.ast)
    const { sourceCode } = context

    const checkClass = (node: ESTree.Class) => {
      const service = serviceClass(node, names)
      if (service === null) {
        return
      }
      for (const make of serviceMakes(service)) {
        const generator = makeGenerator(make, names)
        if (generator === null) {
          continue
        }
        for (const object of returnedObjects(generator, sourceCode)) {
          for (const property of object.properties) {
            if (property.type !== "Property" || property.computed) {
              continue
            }
            const operation = operationOf({ value: property.value, names, sourceCode })
            if (operation === null || hasSpan({ node: operation, names, sourceCode })) {
              continue
            }
            context.report({
              node: property,
              messageId: "missingSpan",
              data: { operation: sourceCode.getText(property.key), service: service.name ?? "Service" }
            })
          }
        }
      }
    }

    return { ClassDeclaration: checkClass, ClassExpression: checkClass }
  }
})
