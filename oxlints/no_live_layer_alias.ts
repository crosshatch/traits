import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { unwrapExpression } from "./shared/effect_modules.ts"

const alternativeName = /^(?:layer)?(?:Test|Fake|Stub|Mock)$/u
const liveNames: ReadonlySet<string> = new Set(["Live", "layer"])

const liveReference = (node: ESTree.Node): string | null => {
  const expression = unwrapExpression(node)
  if (expression.type === "ArrowFunctionExpression" && expression.expression) {
    return liveReference(expression.body)
  }
  if (
    expression.type !== "MemberExpression" ||
    expression.computed ||
    expression.property.type !== "Identifier" ||
    !liveNames.has(expression.property.name)
  ) {
    return null
  }
  if (expression.object.type === "ThisExpression") {
    return `this.${expression.property.name}`
  }
  return expression.object.type === "Identifier" ? `${expression.object.name}.${expression.property.name}` : null
}

/** Ban a test-double layer that is only the live layer under another name. */
export const noLiveLayerAlias = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow a static `Test`, `Fake`, `Stub` or `Mock` layer that returns the live layer unchanged."
    },
    messages: {
      alias:
        "`static {{name}}` is `{{live}}` under another name. A test layer earns its name by being a different implementation; delete it and use the live layer."
    }
  },
  create(context) {
    return {
      PropertyDefinition(node) {
        if (
          !node.static ||
          node.computed ||
          node.key.type !== "Identifier" ||
          !alternativeName.test(node.key.name) ||
          node.value === null
        ) {
          return
        }
        const live = liveReference(node.value)
        if (live !== null) {
          context.report({ node, messageId: "alias", data: { name: node.key.name, live } })
        }
      }
    }
  }
})
