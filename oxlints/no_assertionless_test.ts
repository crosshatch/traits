import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { contains, isFunction, isTestFile } from "./shared/effect_modules.ts"
import { assertionNames, chainRoot } from "./shared/test_assertions.ts"

const testNames: ReadonlySet<string> = new Set(["it", "test"])
const runModifiers: ReadonlySet<string> = new Set([
  "concurrent",
  "effect",
  "fails",
  "live",
  "only",
  "scoped",
  "scopedLive",
  "sequential"
])
const smokeTitle =
  /\b(?:does(?:n'?t| not) (?:throw|crash|fail|error)|(?:not|never) throws?|without (?:crashing|errors?|throwing|exceptions?|failing)|smoke)\b/iu
const helperAssertion = /^(?:assert|expect|verify)(?:[A-Z0-9_]|$)/u

function modifiers(callee: ESTree.Node): readonly string[] | undefined {
  const names: string[] = []
  let current = callee
  while (current.type === "MemberExpression") {
    if (current.computed || current.property.type !== "Identifier") {
      return undefined
    }
    names.unshift(current.property.name)
    current = current.object
  }
  return current.type === "Identifier" && testNames.has(current.name) ? names : undefined
}

function titleOf(node: ESTree.Node | undefined): string {
  if (node?.type === "Literal" && Predicate.isString(node.value)) {
    return node.value
  }
  return node?.type === "TemplateLiteral"
    ? Array.join(
        Array.map(node.quasis, (quasi) => quasi.value.raw),
        "…"
      )
    : "<dynamic>"
}

const calleeName = (call: ESTree.CallExpression): string | undefined => {
  const callee = call.callee
  if (callee.type === "Identifier") {
    return callee.name
  }
  return callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier"
    ? callee.property.name
    : undefined
}

/** Flag test cases whose body asserts nothing, so they pass whatever the code does. */
export const noAssertionlessTest = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow test cases, including it.effect and it.live cases, that contain no assertion."
    },
    messages: {
      noAssertions:
        'Test "{{title}}" asserts nothing, so it passes whatever the code does. Assert on the behavior the title names, or title it as a smoke test ("does not throw").'
    }
  },
  create(context) {
    if (!isTestFile(context.filename)) {
      return {}
    }
    const names = assertionNames(context.sourceCode.ast)
    const tests: { readonly node: ESTree.CallExpression; readonly title: string; readonly body: ESTree.Node }[] = []
    const helpers = new Map<string, ESTree.Node>()
    const asserting = new Set<string>()
    const isAssertion = (node: ESTree.Node): boolean => {
      if (node.type === "ThrowStatement" || (node.type === "Identifier" && asserting.has(node.name))) {
        return true
      }
      if (node.type !== "CallExpression") {
        return false
      }
      const root = chainRoot(node.callee)
      const name = calleeName(node)
      return (
        (root.type === "Identifier" && names.has(root.name)) ||
        (name !== undefined && (helperAssertion.test(name) || asserting.has(name)))
      )
    }
    return {
      CallExpression(node) {
        const chain = modifiers(node.callee)
        if (chain === undefined || !Array.every(chain, (modifier) => runModifiers.has(modifier))) {
          return
        }
        const body = Option.getOrUndefined(Array.findFirst(node.arguments, isFunction))
        if (body !== undefined) {
          tests.push({ node, title: titleOf(node.arguments[0]), body })
        }
      },
      FunctionDeclaration(node) {
        if (node.id !== null) {
          helpers.set(node.id.name, node)
        }
      },
      VariableDeclarator(node) {
        if (node.id.type === "Identifier" && node.init !== null) {
          helpers.set(node.id.name, node.init)
        }
      },
      "Program:exit"() {
        let grew = true
        while (grew) {
          grew = false
          for (const [name, helper] of helpers) {
            if (!asserting.has(name) && contains(helper, isAssertion)) {
              asserting.add(name)
              grew = true
            }
          }
        }
        for (const test of tests) {
          if (!smokeTitle.test(test.title) && !contains(test.body, isAssertion)) {
            context.report({ node: test.node, messageId: "noAssertions", data: { title: test.title } })
          }
        }
      }
    }
  }
})
