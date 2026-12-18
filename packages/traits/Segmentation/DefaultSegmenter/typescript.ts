import { Array, Effect, Stream, String } from "effect"
import { parse, type Node } from "oxc-parser"

import type { Input } from "../../Input/index.ts"
import { SegmentationError } from "../SegmentationError.ts"
import { SegmentationPolicy } from "../SegmentationPolicy.ts"
import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"
import { TokenCounter } from "../TokenCounter.ts"

export const typescript: SegmentStreamFactory = Effect.fnUntraced(function* (input: Input) {
  const { content } = input
  const policy = yield* SegmentationPolicy
  const counter = yield* TokenCounter
  if (counter.fits(content, policy.maxTokens)) return Stream.make({ input })
  const result = yield* Effect.tryPromise({
    try: () => parse(String.toLowerCase(input.path), content, { sourceType: "unambiguous" }),
    catch: (cause) => SegmentationError.make({ path: input.path, cause })
  })
  return SegmentStream.fromOffsets(input, function* (fits) {
    for (const error of result.errors) {
      const severity: string = error.severity
      if (severity === "Error") return
    }
    function* visit(nodes: ReadonlyArray<Node>): Generator<number> {
      let previousEnd = 0
      for (const node of nodes) {
        if (node.type === "JSXText" && String.trim(node.value) === "") continue
        if (previousEnd > 0) {
          // Leave trailing comments on the previous line and leading documentation on the next unit.
          const gap = String.slice(content, previousEnd, node.start)
          const newline = /\r\n?|\n/u.exec(gap)
          yield newline === null ? node.start : previousEnd + newline.index + newline[0].length
        }
        if (!fits(String.slice(content, node.start, node.end))) yield* visit(children(node))
        previousEnd = node.end
      }
    }
    // Keep the last syntax boundary available until we know whether the next unit fits.
    let start = 0
    let previous = 0
    for (const next of visit(result.program.body)) {
      if (previous > start && !fits(String.slice(content, start, next))) {
        yield previous
        start = previous
      }
      previous = next
    }
    if (previous > start && !fits(String.slice(content, start))) yield previous
  })
}, Stream.unwrap)

// Descend through declaration wrappers only when a unit exceeds the budget.
const children = (node: Node): ReadonlyArray<Node> => {
  if (node.type === "ExportNamedDeclaration" || node.type === "ExportDefaultDeclaration")
    return node.declaration === null ? [] : children(node.declaration)
  if (node.type === "ClassDeclaration" || node.type === "ClassExpression") return node.body.body
  if (node.type === "MethodDefinition") return children(node.value)
  if (
    node.type === "FunctionDeclaration" ||
    node.type === "FunctionExpression" ||
    node.type === "ArrowFunctionExpression"
  )
    return node.body === null ? [] : children(node.body)
  if (node.type === "BlockStatement" || node.type === "StaticBlock") return node.body
  if (node.type === "VariableDeclaration") {
    const init = node.declarations[0]?.init
    return node.declarations.length === 1 && init !== null && init !== undefined ? children(init) : node.declarations
  }
  if (node.type === "ParenthesizedExpression") return children(node.expression)
  if (node.type === "ArrayExpression") return Array.filter(node.elements, (element) => element !== null)
  if (node.type === "ObjectExpression") return node.properties
  if (node.type === "JSXElement" || node.type === "JSXFragment") return node.children
  if (node.type === "ReturnStatement") return node.argument === null ? [] : children(node.argument)
  return []
}
