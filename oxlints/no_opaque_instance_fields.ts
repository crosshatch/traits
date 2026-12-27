import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, type EffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const isOpaqueClass = (node: ESTree.Class, names: EffectModuleNames): boolean => {
  const superClass = node.superClass
  return (
    superClass?.type === "CallExpression" &&
    moduleCallName({ node: superClass.callee, names, module: "Schema" }) === "Opaque"
  )
}

const memberName = (member: ESTree.MethodDefinition | ESTree.PropertyDefinition): string =>
  member.key.type === "Identifier" || member.key.type === "PrivateIdentifier" ? member.key.name : "member"

/** Keep Schema.Opaque classes pure wrappers without instance members. */
export const noOpaqueInstanceFields = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow instance members on S.Opaque classes, which must stay pure opaque wrappers."
    },
    messages: {
      instanceMember:
        "`S.Opaque` classes are pure opaque wrappers, so do not add the instance member `{{name}}`. Use a static member or a function in the module instead."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    const check = (node: ESTree.Class) => {
      if (!isOpaqueClass(node, names)) {
        return
      }
      for (const member of node.body.body) {
        if ((member.type === "MethodDefinition" || member.type === "PropertyDefinition") && !member.static) {
          context.report({ node: member, messageId: "instanceMember", data: { name: memberName(member) } })
        }
      }
    }
    return { ClassDeclaration: check, ClassExpression: check }
  }
})
