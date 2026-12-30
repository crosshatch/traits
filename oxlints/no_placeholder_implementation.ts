import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"
import { defineRule, type ESTree, type SourceCode } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  type FunctionNode,
  isTestFile,
  moduleCallName
} from "./shared/effect_modules.ts"

const codeNoun =
  "(?:code|file|implementation|functions?|components?|class|logic|methods?|handlers?|routes?|tests?|cases|module|config(?:uration)?|properties|fields|imports|exports|markup|styles?|content|body|types|interfaces|hooks|state|props|endpoints|queries|actions|middleware|helpers|utils|setup)"
const ellipsis = "(?:\\.{3}|\\u2026)"
const subject = `(?:(?:all\\s+)?(?:the\\s+)?(?:rest|remainder)\\s+of\\s+(?:the\\s+|this\\s+|your\\s+)?${codeNoun}|(?:keep(?:ing)?\\s+)?(?:all\\s+)?(?:the\\s+|your\\s+)?(?:existing|previous|original|other|remaining|same|old|more)\\s+${codeNoun})`
const tail =
  "(?:\\s+(?:(?:remains?|stays?|is|are|left)\\s+)?(?:the same|unchanged|as is|as before|here|goes here|go here|omitted|elided|truncated|not shown|for brevity|omitted for brevity))"
const end = `\\s*(?:${ellipsis})?\\s*[)\\].]?\\s*$`

const strongElisions: readonly RegExp[] = [
  new RegExp(`^${ellipsis}\\s*[(\\[]?\\s*${subject}${tail}?${end}`, "u"),
  new RegExp(`^${ellipsis}\\s*[(\\[]?\\s*(?:unchanged|omitted|truncated|snip|same as (?:before|above))${end}`, "u"),
  new RegExp(`^${subject}${tail}${end}`, "u"),
  /^(?:todo:?\s*)?(?:your|add(?:\s+your)?|insert(?:\s+your)?|put(?:\s+your)?|implement(?:\s+your)?|write(?:\s+your)?)\s+(?:own\s+)?(?:code|logic|implementation|business logic)\s+(?:goes\s+)?here\b/u,
  /^(?:the\s+)?(?:code|logic|implementation)\s+(?:goes|would go|omitted|truncated)\s+(?:here|for brevity)\b/u
]
const weakElisions: readonly RegExp[] = [
  new RegExp(`^${subject}${end}`, "u"),
  new RegExp(`^[(\\[]?\\s*(?:unchanged|same as (?:before|above)|as before)${end}`, "u")
]
const directives = /^(?:oxlint|eslint|@ts-|prettier|istanbul|c8|vite)/u
const stubComment =
  /\b(?:todo|fixme|xxx|tbd|stub|stubbed|placeholder|not (?:yet )?implemented|to be implemented|implement (?:this|me|later|here|logic)|needs? (?:an )?implementation|add (?:the )?(?:implementation|logic)|fill (?:this )?in)\b/iu
const notImplemented =
  /^(?:(?:method|function|feature|endpoint|handler|this)\s+)?(?:is\s+)?(?:not\s+(?:yet\s+)?implemented|unimplemented|todo|implement me|not supported yet)\b/iu
const overrideContract =
  /\b(?:subclass|override|overridden|derived|abstract|must be implemented|should be implemented|implemented by|child class)\b/iu
const maxElisionLength = 100
const failingEffects: ReadonlySet<string> = new Set(["die", "dieMessage", "fail"])

const normalize = (comment: ESTree.Comment): string =>
  pipe(
    comment.value,
    String.split("\n"),
    Array.map(String.replace(/^\s*\*?\s?/u, "")),
    Array.join(" "),
    String.trim,
    String.toLowerCase
  )

function isElision(comment: ESTree.Comment, sourceCode: SourceCode): boolean {
  if (comment.type === "Block" && pipe(comment.value, String.startsWith("*"))) {
    return false
  }
  const text = normalize(comment)
  if (String.isEmpty(text) || text.length > maxElisionLength || directives.test(text)) {
    return false
  }
  if (Array.some(strongElisions, (pattern) => pattern.test(text))) {
    return true
  }
  const next = pipe(
    sourceCode.text,
    String.slice(comment.range[1]),
    String.trimStart,
    String.charAt(0),
    Option.getOrElse(() => "")
  )
  return (
    Array.some(weakElisions, (pattern) => pattern.test(text)) &&
    (String.isEmpty(next) || pipe("}])", String.includes(next)))
  )
}

const messageOf = (node: ESTree.Node | undefined): string | undefined => {
  if (node?.type === "Literal" && Predicate.isString(node.value)) {
    return node.value
  }
  return node?.type === "TemplateLiteral"
    ? Array.join(
        Array.map(node.quasis, (quasi) => quasi.value.raw),
        "…"
      )
    : undefined
}

const isPlaceholderMessage = (message: string | undefined): message is string =>
  message !== undefined && notImplemented.test(String.trim(message)) && !overrideContract.test(message)

function thrownPlaceholder(statement: ESTree.Statement): string | undefined {
  if (
    statement.type !== "ThrowStatement" ||
    (statement.argument.type !== "NewExpression" && statement.argument.type !== "CallExpression") ||
    statement.argument.callee.type !== "Identifier"
  ) {
    return undefined
  }
  const errorName = statement.argument.callee.name
  const message = messageOf(statement.argument.arguments[0])
  if (/^NotImplemented(?:Error|Exception)?$/u.test(errorName)) {
    return `${errorName}(${message === undefined ? "" : `"${message}"`})`
  }
  return isPlaceholderMessage(message) ? `${errorName}("${message}")` : undefined
}

function failedPlaceholder(expression: ESTree.Node | null | undefined, names: EffectModuleNames): string | undefined {
  if (expression?.type !== "CallExpression") {
    return undefined
  }
  const operator = moduleCallName({ node: expression, names, module: "Effect" })
  if (operator === null || !failingEffects.has(operator)) {
    return undefined
  }
  const argument = expression.arguments[0]
  const message = argument?.type === "NewExpression" ? messageOf(argument.arguments[0]) : messageOf(argument)
  return isPlaceholderMessage(message) ? `Effect.${operator}("${message}")` : undefined
}

function placeholderBody(fn: FunctionNode, names: EffectModuleNames): string | undefined {
  if (fn.body === null) {
    return undefined
  }
  if (fn.body.type !== "BlockStatement") {
    return failedPlaceholder(fn.body, names)
  }
  const only = fn.body.body.length === 1 ? fn.body.body[0] : undefined
  if (only === undefined) {
    return undefined
  }
  return only.type === "ReturnStatement" ? failedPlaceholder(only.argument, names) : thrownPlaceholder(only)
}

const isTrivialValue = (node: ESTree.Node | null): boolean =>
  node === null ||
  (node.type === "Literal" &&
    (node.value === null || node.value === "" || node.value === 0 || Predicate.isBoolean(node.value))) ||
  (node.type === "Identifier" && node.name === "undefined") ||
  (node.type === "ArrayExpression" && Array.isReadonlyArrayEmpty(node.elements)) ||
  (node.type === "ObjectExpression" && Array.isReadonlyArrayEmpty(node.properties))

const isTrivialBody = (body: ESTree.BlockStatement): boolean => {
  const [only, ...rest] = body.body
  return (
    only === undefined ||
    (Array.isReadonlyArrayEmpty(rest) && only.type === "ReturnStatement" && isTrivialValue(only.argument))
  )
}

const functionName = (fn: FunctionNode): string => {
  if (fn.type !== "ArrowFunctionExpression" && fn.id !== null) {
    return fn.id.name
  }
  const parent = fn.parent
  if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier") {
    return parent.id.name
  }
  return (parent.type === "MethodDefinition" || parent.type === "Property" || parent.type === "PropertyDefinition") &&
    parent.key.type === "Identifier"
    ? parent.key.name
    : "This function"
}

/** Flag code an agent left unfinished: elided code, stub bodies and not-implemented placeholders. */
export const noPlaceholderImplementation = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        'Disallow placeholder code: elision comments that stand in for deleted code, TODO-only stub bodies, and functions that only throw or fail with "Not implemented".'
    },
    messages: {
      elided:
        'The comment "{{comment}}" stands in for code that is not there, which silently deletes the original. Restore the missing code or write it out in full.',
      stub: '`{{name}}` is a placeholder: its body does nothing next to a "{{comment}}" comment. Implement it, or fail explicitly if it must not be called yet.',
      notImplemented:
        "`{{name}}` only produces {{placeholder}}, so every call fails at runtime. Implement it before shipping."
    }
  },
  create(context) {
    const sourceCode = context.sourceCode
    const names = collectEffectModuleNames(sourceCode.ast)
    const production = !isTestFile(context.filename)
    const check = (fn: FunctionNode) => {
      if (!production || fn.body === null) {
        return
      }
      const placeholder = placeholderBody(fn, names)
      if (placeholder !== undefined) {
        context.report({ node: fn.body, messageId: "notImplemented", data: { name: functionName(fn), placeholder } })
        return
      }
      if (fn.body.type !== "BlockStatement" || !isTrivialBody(fn.body)) {
        return
      }
      const comment = Option.getOrUndefined(
        Array.findFirst(
          sourceCode.getCommentsInside(fn.body),
          (candidate) => stubComment.test(candidate.value) && !isElision(candidate, sourceCode)
        )
      )
      if (comment !== undefined) {
        context.report({
          loc: comment.loc,
          messageId: "stub",
          data: { name: functionName(fn), comment: String.trim(comment.value) }
        })
      }
    }
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          if (isElision(comment, sourceCode)) {
            context.report({ loc: comment.loc, messageId: "elided", data: { comment: String.trim(comment.value) } })
          }
        }
      },
      FunctionDeclaration: check,
      FunctionExpression: check,
      ArrowFunctionExpression: check
    }
  }
})
