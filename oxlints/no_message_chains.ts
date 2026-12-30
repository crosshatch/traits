import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as String from "effect/String"
import { defineRule, type ESTree, type Location, type SourceCode } from "vite-plus/lint/plugins"

import { isExpressionWrapper, unwrapWrappers } from "./shared/expression_wrappers.ts"

const maxDepth = 3
const maxShownLength = 60

const ignoredRoots: ReadonlySet<string> = new Set([
  "console",
  "document",
  "globalThis",
  "location",
  "navigator",
  "process",
  "self",
  "window"
])

const propertyName = (member: ESTree.MemberExpression): string | undefined =>
  !member.computed && (member.property.type === "Identifier" || member.property.type === "PrivateIdentifier")
    ? member.property.name
    : undefined

const isGetterCall = (call: ESTree.CallExpression, member: ESTree.MemberExpression): boolean => {
  const name = propertyName(member)
  return Array.isReadonlyArrayEmpty(call.arguments) && name !== undefined && /^get[A-Z]/u.test(name)
}

type Chain = {
  readonly depth: number
  readonly root: ESTree.Node
  readonly hasPipe: boolean
}

function measureChain(top: ESTree.Expression): Chain {
  let current = unwrapWrappers(top)
  let run = 0
  let depth = 0
  let hasPipe = false
  for (;;) {
    if (current.type === "MemberExpression") {
      if (!current.computed) {
        run += 1
      } else if (current.property.type !== "Literal") {
        depth = Math.max(depth, run)
        run = 0
      }
      current = unwrapWrappers(current.object)
    } else if (current.type === "CallExpression") {
      const callee = unwrapWrappers(current.callee)
      if (callee.type !== "MemberExpression") {
        break
      }
      if (propertyName(callee) === "pipe") {
        hasPipe = true
      }
      if (isGetterCall(current, callee)) {
        current = callee
      } else {
        depth = Math.max(depth, run)
        run = 0
        current = unwrapWrappers(callee.object)
      }
    } else {
      break
    }
  }
  return { depth: Math.max(depth, run), root: current, hasPipe }
}

function chainTop(node: ESTree.MemberExpression): ESTree.Expression | undefined {
  let top: ESTree.Expression = node
  for (;;) {
    const parent: ESTree.Node | null = top.parent
    if (parent?.type === "MemberExpression" && parent.object === top) {
      return undefined
    }
    if (
      (isExpressionWrapper(parent) && parent.expression === top) ||
      (parent?.type === "CallExpression" && parent.callee === top)
    ) {
      top = parent
    } else {
      return top
    }
  }
}

const isIgnoredRoot = (root: ESTree.Node): boolean =>
  root.type === "MetaProperty" ||
  root.type === "Super" ||
  (root.type === "Identifier" && (ignoredRoots.has(root.name) || /^[A-Z]/u.test(root.name)))

function firstLineLoc(sourceCode: SourceCode, loc: Location): Location {
  if (loc.end.line === loc.start.line) {
    return loc
  }
  const text = Option.getOrElse(Option.fromNullishOr(sourceCode.lines[loc.start.line - 1]), () => "")
  return {
    start: loc.start,
    end: { line: loc.start.line, column: Math.max(loc.start.column, pipe(text, String.trimEnd).length) }
  }
}

function shown(text: string): string {
  const compact = pipe(text, String.replaceAll(/\s+/gu, " "))
  return compact.length <= maxShownLength ? compact : `${pipe(compact, String.slice(0, maxShownLength - 1))}…`
}

/** Flag long navigation chains through other objects' properties and getters. */
export const noMessageChains = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: `Disallow property and getter chains that navigate through more than ${maxDepth} objects.`
    },
    messages: {
      chain: "`{{chain}}` navigates {{depth}} objects deep (limit {{maxDepth}}). Hide the delegate behind one method."
    }
  },
  createOnce(context) {
    return {
      MemberExpression(node) {
        const top = chainTop(node)
        if (top === undefined) {
          return
        }
        const chain = measureChain(top)
        if (chain.depth <= maxDepth || chain.hasPipe || isIgnoredRoot(chain.root)) {
          return
        }
        context.report({
          loc: firstLineLoc(context.sourceCode, top.loc),
          messageId: "chain",
          data: { chain: shown(context.sourceCode.getText(top)), depth: chain.depth, maxDepth }
        })
      }
    }
  }
})
