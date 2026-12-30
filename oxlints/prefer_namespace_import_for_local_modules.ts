import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const RELATIVE = /^\.{1,2}(?:\/|$)/u
const BARREL = /(?:^|\/)(?:\.{1,2}|index(?:\.[cm]?[jt]sx?)?)?$/u
const SEPARATOR = /[/\\]/u
const EXTENSION = /\.[cm]?[jt]sx?$/u
const HELPER_DIRECTORIES = new Set(["util", "shared"])

const resolve = (filename: string, source: string) =>
  Array.reduce(
    pipe(source, String.split("/")),
    Array.dropRight(pipe(filename, String.split(SEPARATOR)), 1),
    (segments, segment) => {
      if (segment === ".") {
        return segments
      }
      return segment === ".." ? Array.dropRight(segments, 1) : [...segments, segment]
    }
  )

const importedName = ({ imported }: ESTree.ImportSpecifier) =>
  imported.type === "Identifier" ? imported.name : imported.value

export const preferNamespaceImportForLocalModules = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require a namespace import when one import names three or more exports of a local module, or aliases two or more with the module's name, unless a name is placed in an object as a shorthand field."
    },
    messages: {
      namespace:
        "Import this module as a namespace (`import * as {{name}}`) and qualify its members, instead of naming {{count}} of its exports.",
      aliases:
        "Import this module as a namespace (`import * as {{name}}`) and qualify its members, instead of aliasing them with the module's name.",
      named:
        "Import `{{name}}` by name and place it in the object as a shorthand field, instead of repeating it as `{{name}}: {{namespace}}.{{name}}`."
    },
    schema: []
  },
  create: (context) => ({
    ImportDeclaration: (node: ESTree.ImportDeclaration) => {
      const source = node.source.value
      if (!RELATIVE.test(source) || BARREL.test(source)) {
        return
      }
      const path = resolve(context.filename, source)
      if (Array.some(Array.dropRight(path, 1), (segment) => HELPER_DIRECTORIES.has(segment))) {
        return
      }
      const identifiers = Array.flatMap(context.sourceCode.getDeclaredVariables(node), (variable) =>
        Array.map(variable.references, (reference) => reference.identifier as ESTree.Node)
      )
      const [specifier] = node.specifiers
      if (specifier?.type === "ImportNamespaceSpecifier") {
        for (const { parent: member } of identifiers) {
          const property = member?.parent
          if (
            member?.type === "MemberExpression" &&
            !member.computed &&
            member.property.type === "Identifier" &&
            property?.type === "Property" &&
            property.parent.type === "ObjectExpression" &&
            property.value === member &&
            !property.computed &&
            property.key.type === "Identifier" &&
            property.key.name === member.property.name
          ) {
            context.report({
              node: property,
              messageId: "named",
              data: { name: property.key.name, namespace: specifier.local.name }
            })
          }
        }
        return
      }
      if (Array.some(identifiers, ({ parent }) => parent?.type === "Property" && parent.shorthand)) {
        return
      }
      const name = pipe(path.at(-1) ?? "", String.replace(EXTENSION, ""))
      const named = Array.filter(node.specifiers, (specifier) => specifier.type === "ImportSpecifier")
      if (named.length >= 3) {
        context.report({ node, messageId: "namespace", data: { name, count: named.length } })
        return
      }
      const aliased = Array.filter(
        named,
        (specifier) =>
          specifier.local.name !== importedName(specifier) &&
          pipe(specifier.local.name, String.toLowerCase, String.includes(pipe(name, String.toLowerCase)))
      )
      if (aliased.length >= 2) {
        context.report({ node, messageId: "aliases", data: { name } })
      }
    }
  })
})
