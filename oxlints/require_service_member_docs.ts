import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, keyName, moduleMemberName, unwrapExpression } from "./shared/effect_modules.ts"

type Member = ESTree.TSPropertySignature | ESTree.TSMethodSignature

const isMember = (node: ESTree.Node): node is Member =>
  node.type === "TSPropertySignature" || node.type === "TSMethodSignature"

const declaredType = (program: ESTree.Program, name: string): ESTree.Node | null => {
  for (const statement of program.body) {
    const declaration =
      statement.type === "ExportNamedDeclaration" && statement.declaration !== null ? statement.declaration : statement
    if (declaration.type === "TSInterfaceDeclaration" && declaration.id.name === name) {
      return declaration.body
    }
    if (declaration.type === "TSTypeAliasDeclaration" && declaration.id.name === name) {
      return declaration.typeAnnotation
    }
  }
  return null
}

const signatures = (program: ESTree.Program, serviceType: ESTree.Node): readonly Member[] => {
  if (serviceType.type === "TSTypeLiteral") {
    return Array.filter(serviceType.members, isMember)
  }
  if (serviceType.type === "TSInterfaceBody") {
    return Array.filter(serviceType.body, isMember)
  }
  if (serviceType.type === "TSIntersectionType") {
    return Array.flatMap(serviceType.types, (part) => signatures(program, part))
  }
  if (serviceType.type === "TSParenthesizedType") {
    return signatures(program, serviceType.typeAnnotation)
  }
  if (
    serviceType.type === "TSTypeReference" &&
    serviceType.typeName.type === "Identifier" &&
    serviceType.typeArguments === null
  ) {
    const declared = declaredType(program, serviceType.typeName.name)
    return declared === null ? [] : signatures(program, declared)
  }
  return []
}

export const requireServiceMemberDocs = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Require a doc comment directly above each member of an Effect service's declared type."
    },
    messages: {
      document: "Give `{{name}}` its own `/** ... */` doc comment directly above it."
    },
    schema: []
  },
  create: (context) => {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    const reported = new Set<ESTree.Node>()
    const isDocumented = (member: Member): boolean => {
      const comment = context.sourceCode.getCommentsBefore(member).at(-1)
      return comment !== undefined && comment.type === "Block" && pipe(comment.value, String.startsWith("*"))
    }
    return {
      CallExpression: (node: ESTree.CallExpression) => {
        const callee = unwrapExpression(node.callee)
        const member = moduleMemberName({
          node: callee.type === "CallExpression" ? unwrapExpression(callee.callee) : callee,
          names,
          module: "Context"
        })
        if (member !== "Service" && member !== "Tag") {
          return
        }
        const serviceType = node.typeArguments?.params[1]
        if (serviceType === undefined) {
          return
        }
        for (const signature of signatures(context.sourceCode.ast, serviceType)) {
          if (reported.has(signature) || isDocumented(signature)) {
            continue
          }
          reported.add(signature)
          context.report({
            node: signature,
            messageId: "document",
            data: { name: keyName(signature.key) ?? context.sourceCode.getText(signature.key) }
          })
        }
      }
    }
  }
})
