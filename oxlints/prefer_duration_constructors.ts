import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModule,
  type EffectModuleNames,
  keyName,
  moduleCallName,
  unwrapExpression
} from "./shared/effect_modules.ts"

const durationApis: ReadonlyMap<EffectModule, ReadonlySet<string>> = new Map<EffectModule, ReadonlySet<string>>([
  ["Effect", new Set(["delay", "sleep", "timeout", "timeoutOption", "timeoutOrElse"])],
  ["Schedule", new Set(["duration", "fixed", "spaced", "windowed"])]
])

const durationApi = (node: ESTree.CallExpression, names: EffectModuleNames): string | null =>
  pipe(
    Array.fromIterable(durationApis),
    Array.findFirst(([module, members]) => {
      const member = moduleCallName({ node, names, module })
      return member !== null && members.has(member) ? Option.some(`${module}.${member}`) : Option.none()
    }),
    Option.getOrNull
  )

const isNumericLiteral = (node: ESTree.Node): node is ESTree.NumericLiteral =>
  node.type === "Literal" && Predicate.isNumber(node.value)

const durationOption = (object: ESTree.ObjectExpression): ESTree.Node | null =>
  pipe(
    object.properties,
    Array.findFirst(
      (property) => property.type === "Property" && !property.computed && keyName(property.key) === "duration"
    ),
    Option.flatMap((property) => (property.type === "Property" ? Option.some(property.value) : Option.none())),
    Option.getOrNull
  )

const numericLiteralIn = (argument: ESTree.CallExpression["arguments"][number]): ESTree.NumericLiteral | null => {
  if (argument.type === "SpreadElement") {
    return null
  }
  const expression = unwrapExpression(argument)
  if (isNumericLiteral(expression)) {
    return expression
  }
  const option = expression.type === "ObjectExpression" ? durationOption(expression) : null
  return option !== null && isNumericLiteral(option) ? option : null
}

/** Require Duration values instead of bare millisecond numbers in Effect and Schedule timing APIs. */
export const preferDurationConstructors = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow bare numeric literals as durations in Effect and Schedule timing APIs, including a `duration` option."
    },
    messages: {
      number:
        '`{{api}}` reads `{{value}}` as milliseconds without saying so. Pass a Duration such as `Duration.millis({{value}})` or `"{{value}} millis"`.'
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const api = durationApi(node, names)
        if (api === null) {
          return
        }
        for (const argument of node.arguments) {
          const literal = numericLiteralIn(argument)
          if (literal !== null) {
            context.report({
              node: literal,
              messageId: "number",
              data: { api, value: literal.raw ?? `${literal.value}` }
            })
          }
        }
      }
    }
  }
})
