import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, type EffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

interface Declared {
  readonly node: ESTree.Node
  readonly exported: boolean
}

const declarationOf = (statement: ESTree.Node): Declared =>
  statement.type === "ExportNamedDeclaration" && statement.declaration !== null
    ? { node: statement.declaration, exported: true }
    : { node: statement, exported: false }

const isTaggedEnumAlias = (node: ESTree.Node, names: EffectModuleNames): node is ESTree.TSTypeAliasDeclaration => {
  if (node.type !== "TSTypeAliasDeclaration" || node.typeAnnotation.type !== "TSTypeReference") {
    return false
  }
  const { typeName } = node.typeAnnotation
  return (
    typeName.type === "TSQualifiedName" &&
    typeName.left.type === "Identifier" &&
    (names.get("Data")?.has(typeName.left.name) ?? false) &&
    typeName.right.name === "TaggedEnum"
  )
}

/** Require each Data.TaggedEnum type alias to have a same-named Data.taggedEnum factory. */
export const requireTaggedEnumFactory = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require each `type X = Data.TaggedEnum<...>` alias to be paired with `const X = Data.taggedEnum<X>()`, exported the same way."
    },
    messages: {
      factory: "Declare `const {{name}} = Data.taggedEnum<{{name}}>()` alongside this tagged enum type.",
      exported: "Export the `{{name}}` type and its `Data.taggedEnum` factory the same way."
    }
  },
  create(context) {
    const program = context.sourceCode.ast
    const names = collectEffectModuleNames(program)
    return {
      Program() {
        const factories = new Map<string, boolean>()
        for (const statement of program.body) {
          const { node, exported } = declarationOf(statement)
          if (node.type !== "VariableDeclaration") {
            continue
          }
          for (const { id, init } of node.declarations) {
            if (id.type === "Identifier" && moduleCallName({ node: init, names, module: "Data" }) === "taggedEnum") {
              factories.set(id.name, exported)
            }
          }
        }
        for (const statement of program.body) {
          const { node, exported } = declarationOf(statement)
          if (!isTaggedEnumAlias(node, names)) {
            continue
          }
          const { name } = node.id
          const factory = factories.get(name)
          if (factory === undefined) {
            context.report({ node: node.id, messageId: "factory", data: { name } })
          } else if (factory !== exported) {
            context.report({ node: node.id, messageId: "exported", data: { name } })
          }
        }
      }
    }
  }
})
