import { pipe } from "effect/Function"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./shared/effect_modules.ts"
import { isTestCode } from "./shared/test_code.ts"

const hooks: ReadonlySet<string> = new Set(["afterAll", "afterEach", "beforeAll", "beforeEach"])

const calledName = (callee: ESTree.Expression): string | null => {
  if (callee.type === "Identifier") {
    return callee.name
  }
  return callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier"
    ? callee.property.name
    : null
}

/** Ban test lifecycle hooks in favor of scoped Effect fixtures. */
export const noTestLifecycleHooks = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow `beforeEach`, `afterEach`, `beforeAll` and `afterAll` in tests." },
    messages: {
      hook: "`{{hook}}` shares fixture state across tests out of sight. Build the fixture in each test, or as a scoped layer with `layer(...)` or `Effect.acquireRelease`."
    }
  },
  create(context) {
    if (!isTestCode(context.filename)) {
      return {}
    }
    return {
      CallExpression(node) {
        const hook = pipe(node.callee, unwrapExpression, calledName)
        if (hook !== null && hooks.has(hook)) {
          context.report({ node, messageId: "hook", data: { hook } })
        }
      }
    }
  }
})
