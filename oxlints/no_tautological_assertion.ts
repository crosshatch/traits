import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { assertionNames, chainRoot, isStatic } from "./shared/test_assertions.ts"

const equalityMatchers: ReadonlySet<string> = new Set([
  "deepEqual",
  "deepStrictEqual",
  "eql",
  "equal",
  "equals",
  "strictEqual",
  "toBe",
  "toEqual",
  "toMatchObject",
  "toStrictEqual"
])

const unconditionalFailures: ReadonlySet<string> = new Set(["fail", "unreachable"])

type Assertion = {
  readonly node: ESTree.CallExpression
  readonly method: string
  readonly values: readonly ESTree.Node[]
}

const propertyName = (node: ESTree.Node): string | undefined =>
  node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier"
    ? node.property.name
    : undefined

function assertionOf(node: ESTree.CallExpression, names: ReadonlySet<string>): Assertion | undefined {
  const method = propertyName(node.callee)
  const root = chainRoot(node.callee)
  if (method === undefined || root.type !== "Identifier" || !names.has(root.name)) {
    return undefined
  }
  if (node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier") {
    return { node, method, values: Array.filter(node.arguments, (argument) => argument.type !== "SpreadElement") }
  }
  let subjectCall: ESTree.Node = node.callee
  while (subjectCall.type === "MemberExpression") {
    subjectCall = subjectCall.object
  }
  if (subjectCall.type !== "CallExpression" || subjectCall.callee !== root) {
    return undefined
  }
  return {
    node,
    method,
    values: Array.filter([...subjectCall.arguments, ...node.arguments], (argument) => argument.type !== "SpreadElement")
  }
}

const isPureReference = (node: ESTree.Node): boolean =>
  node.type === "Identifier" ||
  node.type === "ThisExpression" ||
  (node.type === "MemberExpression" &&
    (!node.computed || node.property.type === "Literal") &&
    isPureReference(node.object))

/** Flag assertions that pass or fail regardless of what the code under test does. */
export const noTautologicalAssertion = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow assertions on constants, such as assert.isTrue(true) or expect(1).toBe(1), and comparisons of a value with itself."
    },
    messages: {
      constant:
        "This assertion only checks constants, so it never tests the code. Assert on a value the code under test produced.",
      self: "This assertion compares `{{subject}}` with itself, so it always passes. Compare the result of the code under test with an independent expected value."
    }
  },
  create(context) {
    const names = assertionNames(context.sourceCode.ast)
    const text = (node: ESTree.Node) => pipe(context.sourceCode.getText(node), String.replaceAll(/\s+/gu, ""))
    return {
      CallExpression(node) {
        if (node.parent.type === "MemberExpression" && node.parent.object === node) {
          return
        }
        const assertion = assertionOf(node, names)
        if (
          assertion === undefined ||
          unconditionalFailures.has(assertion.method) ||
          Array.isReadonlyArrayEmpty(assertion.values)
        ) {
          return
        }
        if (Array.every(assertion.values, isStatic)) {
          context.report({ node, messageId: "constant" })
          return
        }
        const [subject, expected] = assertion.values
        if (
          equalityMatchers.has(assertion.method) &&
          subject !== undefined &&
          expected !== undefined &&
          isPureReference(subject) &&
          text(subject) === text(expected)
        ) {
          context.report({ node, messageId: "self", data: { subject: context.sourceCode.getText(subject) } })
        }
      }
    }
  }
})
