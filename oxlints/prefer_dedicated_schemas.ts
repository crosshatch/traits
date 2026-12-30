import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const member = (node: ESTree.Node): { readonly object: ESTree.Node; readonly name: string } | undefined =>
  node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier"
    ? { object: node.object, name: node.property.name }
    : undefined

const isCall =
  (name: string, ...expected: ReadonlyArray<number>) =>
  (node: ESTree.Node): boolean =>
    node.type === "CallExpression" &&
    member(node.callee)?.name === name &&
    node.arguments.length === expected.length &&
    Array.every(node.arguments, (argument, index) => argument.type === "Literal" && argument.value === expected[index])

const isNonEmpty = (check: ESTree.Node): boolean => isCall("isNonEmpty")(check) || isCall("isMinLength", 1)(check)

const dedicated = [
  { base: "Int", called: false, dedicated: "Natural", matches: isCall("isGreaterThanOrEqualTo", 0) },
  { base: "Number", called: false, dedicated: "Int", matches: isCall("isInt") },
  { base: "String", called: false, dedicated: "NonEmptyString", matches: isNonEmpty },
  { base: "Array", called: true, dedicated: "NonEmptyArray", matches: isNonEmpty }
] as const satisfies ReadonlyArray<{
  readonly base: string
  readonly called: boolean
  readonly dedicated: string
  readonly matches: (check: ESTree.Node) => boolean
}>

/** Require Effect's dedicated schema where a built-in schema is narrowed by the check that defines the dedicated one. */
export const preferDedicatedSchemas = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require a dedicated Effect schema such as Natural, Int, NonEmptyString or NonEmptyArray instead of the equivalent base schema and check."
    },
    fixable: "code",
    messages: {
      dedicated: "Use `{{dedicated}}` instead of `{{base}}` with this check."
    },
    schema: []
  },
  create: (context) => ({
    CallExpression(node) {
      const check = member(node.callee)
      const [first, ...rest] = node.arguments
      if (check?.name !== "check" || first === undefined) {
        return
      }
      const receiver = check.object
      const base = member(receiver.type === "CallExpression" ? receiver.callee : receiver)
      if (base === undefined || base.object.type !== "Identifier") {
        return
      }
      const found = pipe(
        Array.findFirst(
          dedicated,
          (entry) =>
            entry.base === base.name && entry.called === (receiver.type === "CallExpression") && entry.matches(first)
        ),
        Option.getOrUndefined
      )
      if (found === undefined) {
        return
      }
      const text = context.sourceCode.getText()
      const replacement = `${base.object.name}.${found.dedicated}${
        receiver.type === "CallExpression" ? pipe(text, String.slice(receiver.callee.range[1], receiver.range[1])) : ""
      }`
      context.report({
        node: first,
        messageId: "dedicated",
        data: { dedicated: found.dedicated, base: base.name },
        fix: (fixer) =>
          pipe(
            Array.head(rest),
            Option.match({
              onNone: () => fixer.replaceTextRange(node.range, replacement),
              onSome: (next) => fixer.replaceTextRange([node.range[0], next.range[0]], `${replacement}.check(`)
            })
          )
      })
    }
  })
})
