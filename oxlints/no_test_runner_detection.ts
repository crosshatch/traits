import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"
import { isTestCode } from "./shared/test_code.ts"

const testFlags: ReadonlySet<string> = new Set([
  "IS_TEST",
  "JEST_WORKER_ID",
  "NODE_TEST_CONTEXT",
  "TEST",
  "TESTING",
  "VITEST",
  "VITEST_POOL_ID",
  "VITEST_WORKER_ID"
])
const modeVariables: ReadonlySet<string> = new Set(["APP_ENV", "BABEL_ENV", "ENV", "ENVIRONMENT", "MODE", "NODE_ENV"])

const stringValue = (node: ESTree.Node | undefined): string | undefined =>
  node?.type === "Literal" && Predicate.isString(node.value) ? node.value : undefined

function envVariable(node: ESTree.Node): string | undefined {
  if (
    node.type !== "MemberExpression" ||
    node.object.type !== "MemberExpression" ||
    node.object.computed ||
    node.object.object.type !== "Identifier" ||
    node.object.object.name !== "process" ||
    node.object.property.type !== "Identifier" ||
    node.object.property.name !== "env"
  ) {
    return undefined
  }
  if (!node.computed) {
    return node.property.type === "Identifier" ? node.property.name : undefined
  }
  return stringValue(node.property)
}

const isTestMode = (node: ESTree.Node): boolean => {
  const value = stringValue(node)
  return value !== undefined && /^test(?:ing)?$/iu.test(value)
}

/** Ban production code that detects a test runner, which lets tests pass without exercising the real path. */
export const noTestRunnerDetection = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        'Disallow production code that reads test-runner environment variables such as VITEST or checks NODE_ENV for "test".'
    },
    messages: {
      detection:
        "Production code detects the test runner through `{{variable}}`, so tests can take a path production never does. Inject the behavior that differs (a layer, a config value with a real meaning) instead of branching on the test environment."
    }
  },
  create(context) {
    if (isTestCode(context.filename)) {
      return {}
    }
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      MemberExpression(node) {
        const variable = envVariable(node)
        if (variable !== undefined && testFlags.has(variable)) {
          context.report({ node, messageId: "detection", data: { variable } })
        }
      },
      BinaryExpression(node) {
        if (node.operator !== "===" && node.operator !== "!==" && node.operator !== "==" && node.operator !== "!=") {
          return
        }
        for (const [variableSide, valueSide] of [
          [node.left, node.right],
          [node.right, node.left]
        ] as const) {
          const variable = envVariable(variableSide)
          if (variable !== undefined && modeVariables.has(variable) && isTestMode(valueSide)) {
            context.report({ node, messageId: "detection", data: { variable } })
          }
        }
      },
      CallExpression(node) {
        const variable = stringValue(node.arguments[0])
        if (
          moduleCallName({ node, names, module: "Config" }) !== null &&
          variable !== undefined &&
          testFlags.has(variable)
        ) {
          context.report({ node, messageId: "detection", data: { variable } })
        }
      }
    }
  }
})
