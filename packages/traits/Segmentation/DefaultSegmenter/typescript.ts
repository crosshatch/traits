import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"
import * as String from "effect/String"
import type { Node } from "oxc-parser"

import type { Input } from "../../schema/index.ts"
import { SegmentationError } from "../SegmentationError.ts"
import * as SegmentStream from "../SegmentStream/SegmentStream.ts"
import type { SegmentStreamFactory } from "../SegmentStreamFactory.ts"

export const typescript: SegmentStreamFactory = Effect.fnUntraced(function* (input: Input) {
  const { content } = input
  const { parse } = yield* Effect.promise(() => import("oxc-parser"))
  const result = yield* Effect.tryPromise({
    try: () => parse(String.toLowerCase(input.path), content, { sourceType: "unambiguous" }),
    catch: (cause) => SegmentationError.make({ path: input.path, cause })
  })
  return SegmentStream.fromBoundaries(
    input,
    Effect.fnUntraced(function* (fits) {
      const boundaries: Array<number> = []
      for (const error of result.errors) {
        const severity: string = error.severity
        if (severity === "Error") {
          return boundaries
        }
      }
      const visit: (nodes: ReadonlyArray<Node>) => Effect.Effect<void> = Effect.fnUntraced(function* (nodes) {
        let previousEnd = 0
        for (const node of nodes) {
          if (node.type === "JSXText" && String.trim(node.value) === "") {
            continue
          }
          if (previousEnd > 0) {
            // Leave trailing comments on the previous line and leading documentation on the next unit.
            const gap = String.slice(content, previousEnd, node.start)
            const newline = /\r\n?|\n/u.exec(gap)
            boundaries.push(newline === null ? node.start : previousEnd + newline.index + newline[0].length)
          }
          if (!(yield* fits(String.slice(content, node.start, node.end)))) {
            yield* visit(children(node))
          }
          previousEnd = node.end
        }
      })
      yield* visit(result.program.body)
      return boundaries
    })
  )
}, Stream.unwrap)

// Descend through declaration wrappers only when a unit exceeds the budget.
const children = (node: Node): ReadonlyArray<Node> => {
  if (node.type === "ExportNamedDeclaration" || node.type === "ExportDefaultDeclaration") {
    return node.declaration === null ? [] : children(node.declaration)
  }
  if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
    return node.body.body
  }
  if (node.type === "MethodDefinition") {
    return children(node.value)
  }
  if (
    node.type === "FunctionDeclaration" ||
    node.type === "FunctionExpression" ||
    node.type === "ArrowFunctionExpression"
  ) {
    return node.body === null ? [] : children(node.body)
  }
  if (node.type === "BlockStatement" || node.type === "StaticBlock") {
    return node.body
  }
  if (node.type === "VariableDeclaration") {
    const init = node.declarations[0]?.init
    return node.declarations.length === 1 && init !== null && init !== undefined ? children(init) : node.declarations
  }
  if (node.type === "ParenthesizedExpression") {
    return children(node.expression)
  }
  if (node.type === "ArrayExpression") {
    return Array.filter(node.elements, (element) => element !== null)
  }
  if (node.type === "ObjectExpression") {
    return node.properties
  }
  if (node.type === "JSXElement" || node.type === "JSXFragment") {
    return node.children
  }
  if (node.type === "ReturnStatement") {
    return node.argument === null ? [] : children(node.argument)
  }
  return []
}
