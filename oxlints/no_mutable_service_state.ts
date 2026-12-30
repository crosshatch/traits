import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { defineRule, type ESTree, type Variable } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  type FunctionNode,
  isFunction,
  makeGenerator,
  moduleCallName,
  pipeReceiver,
  serviceClass,
  serviceMakes,
  unwrapExpression,
  walk
} from "./shared/effect_modules.ts"

const layerFactories: ReadonlySet<string> = new Set(["effect", "scoped", "succeed", "sync"])

function enclosingFunction(node: ESTree.Node): Option.Option<ESTree.Node> {
  let current = node.parent
  while (current !== null && current.type !== "Program") {
    if (isFunction(current)) {
      return Option.some(current)
    }
    current = current.parent
  }
  return Option.none()
}

const factoryFunctions = (expression: ESTree.Expression, names: EffectModuleNames): readonly FunctionNode[] => {
  const unwrapped = unwrapExpression(expression)
  const generator = makeGenerator(unwrapped, names)
  const own = unwrapped.type === "ArrowFunctionExpression" || unwrapped.type === "FunctionExpression" ? [unwrapped] : []
  return generator === null ? own : [...own, generator]
}

const layerBody = (node: ESTree.CallExpression): ESTree.Expression | null => {
  const last = node.arguments.at(-1)
  if (node.arguments.length >= 2) {
    return last === undefined || last.type === "SpreadElement" ? null : last
  }
  const parent = node.parent
  return parent?.type === "CallExpression" && parent.arguments[0] === node ? pipeReceiver(parent) : null
}

const ownLets = (factory: FunctionNode): readonly ESTree.VariableDeclarator[] => {
  const declarators: ESTree.VariableDeclarator[] = []
  if (factory.body === null) {
    return declarators
  }
  walk(factory.body, (node) => {
    if (node !== factory.body && isFunction(node)) {
      return false
    }
    if (node.type === "VariableDeclaration" && node.kind === "let") {
      declarators.push(...node.declarations)
    }
    return true
  })
  return declarators
}

const capturedByMethod = (variable: Variable, factory: FunctionNode): boolean =>
  Array.some(variable.references, (reference) =>
    Option.exists(enclosingFunction(reference.identifier), (owner) => owner !== factory)
  )

/** Flag `let` bindings of a service factory that the service's functions read or reassign. */
export const noMutableServiceState = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow `let` bindings in Layer and Context.Service factories that the constructed service's functions capture."
    },
    messages: {
      mutableState:
        "`{{name}}` is state of this service hidden in a `let` its functions capture. Hold it in a `Ref`, or in a `MutableRef` when the service's methods are synchronous."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    const checked = new Set<FunctionNode>()
    const check = (expression: ESTree.Expression) => {
      for (const factory of factoryFunctions(expression, names)) {
        if (checked.has(factory)) {
          continue
        }
        checked.add(factory)
        for (const declarator of ownLets(factory)) {
          for (const variable of context.sourceCode.getDeclaredVariables(declarator)) {
            const identifier = variable.identifiers[0]
            if (identifier !== undefined && capturedByMethod(variable, factory)) {
              context.report({ node: identifier, messageId: "mutableState", data: { name: variable.name } })
            }
          }
        }
      }
    }
    const checkService = (node: ESTree.Class) => {
      const service = serviceClass(node, names)
      if (service !== null) {
        Array.forEach(serviceMakes(service), check)
      }
    }
    return {
      CallExpression(node) {
        const factory = moduleCallName({ node, names, module: "Layer" })
        const body = factory !== null && layerFactories.has(factory) ? layerBody(node) : null
        if (body !== null) {
          check(body)
        }
      },
      ClassDeclaration: checkService,
      ClassExpression: checkService
    }
  }
})
