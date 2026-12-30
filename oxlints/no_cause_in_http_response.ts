import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, type EffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const bodyConstructors: ReadonlySet<string> = new Set(["html", "json", "raw", "text", "unsafeJson"])
const causeRenderers: ReadonlySet<string> = new Set(["pretty", "squash"])
const blanketCatches: ReadonlySet<string> = new Set(["catch", "catchCause"])

type Leak = {
  readonly names: EffectModuleNames
  readonly caught: Option.Option<string>
}

const on = Match.discriminator("type")

function leaks(node: ESTree.Node, leak: Leak): boolean {
  const isCaught = (candidate: ESTree.Node): boolean =>
    candidate.type === "Identifier" && Option.contains(leak.caught, candidate.name)
  const any = (nodes: readonly (ESTree.Node | null)[]) =>
    Array.some(nodes, (child) => child !== null && leaks(child, leak))
  return Match.value(node).pipe(
    on("Identifier", (identifier) => isCaught(identifier)),
    on("CallExpression", (call) => {
      const rendered = moduleCallName({ node: call, names: leak.names, module: "Cause" })
      return (
        (rendered !== null && causeRenderers.has(rendered)) ||
        (call.callee.type === "Identifier" &&
          call.callee.name === "String" &&
          Array.some(call.arguments, (argument) => isCaught(argument))) ||
        any(call.arguments)
      )
    }),
    on("NewExpression", (call) => any(call.arguments)),
    on(
      "MemberExpression",
      (member) =>
        (!member.computed &&
          isCaught(member.object) &&
          member.property.type === "Identifier" &&
          member.property.name === "message") ||
        leaks(member.object, leak)
    ),
    on("TemplateLiteral", (template) => any(template.expressions)),
    on("ConditionalExpression", (conditional) =>
      any([conditional.test, conditional.consequent, conditional.alternate])
    ),
    on("LogicalExpression", "BinaryExpression", (binary) => any([binary.left, binary.right])),
    on("UnaryExpression", "AwaitExpression", "SpreadElement", (wrapper) => leaks(wrapper.argument, leak)),
    on(
      "ParenthesizedExpression",
      "TSAsExpression",
      "TSSatisfiesExpression",
      "TSTypeAssertion",
      "TSNonNullExpression",
      "ChainExpression",
      (wrapper) => leaks(wrapper.expression, leak)
    ),
    on("ArrayExpression", (array) => any(array.elements)),
    on("ObjectExpression", (object) =>
      any(
        Array.map(object.properties, (property) =>
          property.type === "SpreadElement" ? property.argument : property.value
        )
      )
    ),
    Match.orElse(() => false)
  )
}

function caughtBinding(node: ESTree.Node, names: EffectModuleNames): Option.Option<string> {
  let current = node.parent
  while (current !== null && current.type !== "Program") {
    const parent = current.parent
    if (
      (current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression") &&
      parent?.type === "CallExpression" &&
      blanketCatches.has(moduleCallName({ node: parent, names, module: "Effect" }) ?? "")
    ) {
      const first = current.params[0]
      return first?.type === "Identifier" ? Option.some(first.name) : Option.none()
    }
    current = parent
  }
  return Option.none()
}

/** Flag Cause or caught-error detail rendered into an HTTP response body. */
export const noCauseInHttpResponse = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Cause.pretty, Cause.squash or a caught error flowing into an HTTP response body, which leaks internals to clients."
    },
    messages: {
      leak: "This response body renders failure detail, which can leak internals to the client. Log the cause on the server (`Effect.logError(Cause.pretty(cause))`) and return a generic body."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    const check = (node: ESTree.Node, body: ESTree.Node) => {
      if (leaks(body, { names, caught: caughtBinding(node, names) })) {
        context.report({ node, messageId: "leak" })
      }
    }
    return {
      CallExpression(node) {
        const constructor = moduleCallName({ node, names, module: "HttpServerResponse" })
        const body = node.arguments[0]
        if (constructor !== null && bodyConstructors.has(constructor) && body !== undefined) {
          check(node, body)
        }
      },
      NewExpression(node) {
        const body = node.arguments[0]
        if (node.callee.type === "Identifier" && node.callee.name === "Response" && body !== undefined) {
          check(node, body)
        }
      }
    }
  }
})
