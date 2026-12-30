import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { isFunction } from "./shared/effect_modules.ts"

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

/** Flag module-level `let`/`var` bindings that functions reassign. */
export const noMutableModuleState = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow module-level `let` and `var` bindings that functions reassign."
    },
    messages: {
      mutableData:
        "`{{name}}` is module-level state reassigned in {{functions}}. Give it one owner, such as the function or factory that uses it or a service's `Ref`, or derive it where needed."
    }
  },
  createOnce(context) {
    return {
      Program(program) {
        for (const statement of program.body) {
          if (statement.type !== "VariableDeclaration" || (statement.kind !== "let" && statement.kind !== "var")) {
            continue
          }
          for (const declarator of statement.declarations) {
            for (const variable of context.sourceCode.getDeclaredVariables(declarator)) {
              const writers = new Set(
                Array.getSomes(
                  Array.map(
                    Array.filter(variable.references, (reference) => reference.isWrite() && !reference.init),
                    (reference) => enclosingFunction(reference.identifier)
                  )
                )
              )
              const identifier = variable.identifiers[0]
              if (writers.size > 0 && identifier !== undefined) {
                context.report({
                  node: identifier,
                  messageId: "mutableData",
                  data: {
                    name: variable.name,
                    functions: writers.size === 1 ? "1 function" : `${writers.size} functions`
                  }
                })
              }
            }
          }
        }
      }
    }
  }
})
