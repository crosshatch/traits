import type { ESTree } from "vite-plus/lint/plugins"

export type ExpressionWrapper =
  | ESTree.ChainExpression
  | ESTree.ParenthesizedExpression
  | ESTree.TSAsExpression
  | ESTree.TSNonNullExpression
  | ESTree.TSSatisfiesExpression
  | ESTree.TSTypeAssertion

/** Return whether a node only wraps an expression in parentheses, a type-only form or an optional chain. */
export const isExpressionWrapper = (node: ESTree.Node | null): node is ExpressionWrapper =>
  node !== null &&
  (node.type === "ChainExpression" ||
    node.type === "ParenthesizedExpression" ||
    node.type === "TSAsExpression" ||
    node.type === "TSNonNullExpression" ||
    node.type === "TSSatisfiesExpression" ||
    node.type === "TSTypeAssertion")

/** Strip parentheses, type-only wrappers and optional-chain wrappers from an expression. */
export function unwrapWrappers(node: ESTree.Expression): ESTree.Expression {
  let current = node
  while (isExpressionWrapper(current)) {
    current = current.expression
  }
  return current
}

/** Climb from a node through the wrappers that hold it. */
export function outermostWrapper(node: ESTree.Node): ESTree.Node {
  let current = node
  while (isExpressionWrapper(current.parent)) {
    current = current.parent
  }
  return current
}
