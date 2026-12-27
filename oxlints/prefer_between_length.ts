import { Array } from "effect"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const memberName = (node: ESTree.Node): string | null =>
  node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : null

const calledMember = (node: ESTree.Node): string | null =>
  node.type === "CallExpression" ? memberName(node.callee) : null

const isCheckCall = (node: ESTree.Node): node is ESTree.CallExpression =>
  node.type === "CallExpression" && memberName(node.callee) === "check"

const chainedChecks = (node: ESTree.CallExpression): readonly ESTree.Node[] => {
  const checks: ESTree.Node[] = [...node.arguments]
  let receiver = node.callee.type === "MemberExpression" ? node.callee.object : null
  while (receiver !== null && isCheckCall(receiver)) {
    checks.push(...receiver.arguments)
    receiver = receiver.callee.type === "MemberExpression" ? receiver.callee.object : null
  }
  return checks
}

const isInnerCheck = (node: ESTree.CallExpression): boolean =>
  node.parent.type === "MemberExpression" && node.parent.object === node && isCheckCall(node.parent.parent)

export const preferBetweenLength = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require one isBetweenLength check instead of paired isMinLength and isMaxLength checks." },
    messages: {
      between: "Replace the paired `isMinLength` and `isMaxLength` checks with `isBetweenLength(minimum, maximum)`."
    },
    schema: []
  },
  create: (context) => ({
    CallExpression: (node: ESTree.CallExpression) => {
      const isCheck = memberName(node.callee) === "check"
      if (isCheck && isInnerCheck(node)) {
        return
      }
      const checks = isCheck ? chainedChecks(node) : node.arguments
      const has = (name: string): boolean => Array.some(checks, (check) => calledMember(check) === name)
      if (has("isMinLength") && has("isMaxLength")) {
        context.report({ node, messageId: "between" })
      }
    }
  })
})
