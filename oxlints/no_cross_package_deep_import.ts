import Path from "node:path"

import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import { fileDirectory, findPackageInfo } from "./shared/package_info.ts"

const RELATIVE = /^\.{1,2}(?:\/|$)/u
const INTERNAL = /^(?:@[^/]+\/)?[^/.][^/]*\/(?:src|dist)\//u

export const noCrossPackageDeepImport = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow importing another package's internal modules through a relative path that leaves the importing package or a deep src or dist path."
    },
    messages: {
      leaves:
        "This relative import reaches into the package `{{name}}`. Import from that package by name, through an entry point it exports.",
      internal: "Import from an entry point the package exports, not from its src or dist directory."
    },
    schema: []
  },
  create: (context) => {
    const directory = fileDirectory(context)
    const check = (source: ESTree.StringLiteral) => {
      if (INTERNAL.test(source.value)) {
        context.report({ node: source, messageId: "internal" })
        return
      }
      if (!RELATIVE.test(source.value)) {
        return
      }
      const target = findPackageInfo(context, Path.dirname(Path.resolve(directory, source.value)))
      if (target !== null && pipe(Path.relative(target.directory, directory), String.startsWith(".."))) {
        context.report({ node: source, messageId: "leaves", data: { name: target.name } })
      }
    }
    return {
      ExportAllDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => {
        if (node.source !== null) {
          check(node.source)
        }
      },
      ImportDeclaration: (node) => check(node.source)
    }
  }
})
