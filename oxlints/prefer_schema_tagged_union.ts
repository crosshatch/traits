import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { keyName } from "./shared/effect_modules.ts"

const isVariantTag = (member: ESTree.TSSignature): boolean => {
  if (member.type !== "TSPropertySignature" || member.computed || keyName(member.key) !== "_tag") {
    return false
  }
  const type = member.typeAnnotation?.typeAnnotation
  return (
    type?.type === "TSLiteralType" &&
    type.literal.type === "Literal" &&
    Predicate.isString(type.literal.value) &&
    String.isNonEmpty(type.literal.value)
  )
}

const isTaggedTypeLiteral = (type: ESTree.TSType): boolean =>
  type.type === "TSTypeLiteral" && Array.some(type.members, isVariantTag)

/** Require Schema tagged unions over unions of hand-written `_tag` object types. */
export const preferSchemaTaggedUnion = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: 'Disallow unions of two or more hand-written `{ _tag: "…" }` object types.' },
    messages: {
      taggedUnion:
        "Hand-written `_tag` union. Declare it with `S.TaggedUnion` (or `S.TaggedErrorClass` variants for failures) so each case gets a constructor, guard and codec."
    }
  },
  create(context) {
    return {
      TSUnionType(node) {
        if (Array.filter(node.types, isTaggedTypeLiteral).length >= 2) {
          context.report({ node, messageId: "taggedUnion" })
        }
      }
    }
  }
})
