import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const filterConstructors: ReadonlySet<string> = new Set(["makeFilter", "makeFilterGroup"])
const requiredKeys = ["identifier", "title", "description"] as const

const presentKeys = (annotations: ESTree.ObjectExpression): ReadonlySet<string> =>
  new Set(
    Array.filterMap(annotations.properties, (property) =>
      property.type === "Property" && !property.computed
        ? Match.value(property.key).pipe(
            Match.when({ type: "Identifier" }, (key) => Result.succeed(key.name)),
            Match.when({ type: "Literal" }, (key) =>
              Predicate.isString(key.value) ? Result.succeed(key.value) : Result.failVoid
            ),
            Match.orElse(() => Result.failVoid)
          )
        : Result.failVoid
    )
  )

/** Require reusable schema filters to carry an identifier, title and description. */
export const requireFilterMetadata = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require S.makeFilter and S.makeFilterGroup annotations to include identifier, title and description."
    },
    messages: {
      missing:
        "`S.{{constructor}}` is missing {{keys}} in its annotations. Give every schema check an `identifier`, `title` and `description` so failures, documentation and JSON Schema name what it enforces."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const constructor = moduleCallName({ node, names, module: "Schema" })
        if (constructor === null || !filterConstructors.has(constructor)) {
          return
        }
        const annotations = node.arguments[1]
        if (annotations !== undefined && annotations.type !== "ObjectExpression") {
          return
        }
        const present = annotations === undefined ? new Set<string>() : presentKeys(annotations)
        const missing = Array.filter(requiredKeys, (key) => !present.has(key))
        if (Array.isReadonlyArrayNonEmpty(missing)) {
          context.report({
            node,
            messageId: "missing",
            data: {
              constructor,
              keys: Array.join(
                Array.map(missing, (key) => `\`${key}\``),
                ", "
              )
            }
          })
        }
      }
    }
  }
})
