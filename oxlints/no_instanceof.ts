import * as Option from "effect/Option"
import * as Record from "effect/Record"
import { defineRule, type ESTree, type Scope } from "vite-plus/lint/plugins"

const builtinChecks: Record.ReadonlyRecord<string, string> = {
  Array: "`Array.isArray(value)`",
  Error: "`Predicate.isError(value)`",
  Date: "`Predicate.isDate(value)`",
  Map: "`Predicate.isMap(value)`",
  Set: "`Predicate.isSet(value)`",
  RegExp: "`Predicate.isRegExp(value)`",
  Promise: "`Predicate.isPromise(value)`",
  Uint8Array: "`Predicate.isUint8Array(value)`",
  Function: "`Predicate.isFunction(value)`"
}

const isDeclared = (scope: Scope | null, name: string): boolean =>
  scope !== null && ((scope.set.get(name)?.defs.length ?? 0) > 0 || isDeclared(scope.upper, name))

export const noInstanceof = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow instanceof in favor of schema refinements and named predicates." },
    messages: {
      instanceof:
        "Replace `instanceof` with a named check: `S.is(X)` for schemas and schema classes, `Predicate.isTagged` or a `_tag` refinement for tagged values, `Predicate.isError` for unknown thrown values, or a predicate on the value's shape.",
      builtin: "Replace `instanceof {{name}}` with {{check}}."
    },
    schema: []
  },
  create: (context) => ({
    BinaryExpression: (node: ESTree.BinaryExpression) => {
      if (node.operator !== "instanceof") {
        return
      }
      const { right } = node
      const check =
        right.type === "Identifier" && !isDeclared(context.sourceCode.getScope(right), right.name)
          ? Option.getOrUndefined(Record.get(builtinChecks, right.name))
          : undefined
      if (check !== undefined && right.type === "Identifier") {
        context.report({ node, messageId: "builtin", data: { name: right.name, check } })
        return
      }
      context.report({ node, messageId: "instanceof" })
    }
  })
})
