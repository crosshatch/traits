import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./shared/effect_modules.ts"
import { isTestCode } from "./shared/test_code.ts"

const chainMethods: ReadonlySet<string> = new Set(["catch", "finally", "then"])

const isEffectPackage = (source: string): boolean =>
  source === "effect" || pipe(source, String.startsWith("effect/")) || pipe(source, String.startsWith("@effect/"))

/** Ban Promise `.then` / `.catch` / `.finally` chains in tests. */
export const noPromiseChainsInTests = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow Promise `.then`, `.catch` and `.finally` chains in tests." },
    messages: {
      chain:
        "Avoid Promise `.{{method}}(...)` in tests. Write the test as an Effect: `yield*` each step in `it.effect`, and use a scope for cleanup."
    }
  },
  create(context) {
    if (!isTestCode(context.filename)) {
      return {}
    }
    const effectBindings = new Set<string>()
    for (const statement of context.sourceCode.ast.body) {
      if (statement.type === "ImportDeclaration" && isEffectPackage(statement.source.value)) {
        for (const specifier of statement.specifiers) {
          effectBindings.add(specifier.local.name)
        }
      }
    }
    return {
      CallExpression(node) {
        const callee = unwrapExpression(node.callee)
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property.type !== "Identifier" ||
          !chainMethods.has(callee.property.name) ||
          (callee.object.type === "Identifier" && effectBindings.has(callee.object.name))
        ) {
          return
        }
        context.report({ node, messageId: "chain", data: { method: callee.property.name } })
      }
    }
  }
})
