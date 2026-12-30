import { pipe } from "effect/Function"
import * as String from "effect/String"
import type { ESTree, Rule } from "vite-plus/lint/plugins"

import { fileDirectory, findPackageInfo } from "./shared/package_info.ts"

export const noPackageSelfImport: Rule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow importing a package by name from within that same package."
    },
    messages: {
      packageSelfImport: "Do not import '{{ packageName }}' from within itself. Use relative imports instead."
    },
    schema: []
  },
  create: (context) => {
    const packageInfo = findPackageInfo(context, fileDirectory(context))

    if (packageInfo === null) {
      return {}
    }

    const checkSource = (source: ESTree.StringLiteral) => {
      if (source.value !== packageInfo.name && !pipe(source.value, String.startsWith(`${packageInfo.name}/`))) {
        return
      }

      context.report({
        node: source,
        messageId: "packageSelfImport",
        data: { packageName: packageInfo.name }
      })
    }

    return {
      ExportAllDeclaration: (node) => checkSource(node.source),
      ExportNamedDeclaration: (node) => {
        if (node.source !== null) {
          checkSource(node.source)
        }
      },
      ImportDeclaration: (node) => checkSource(node.source)
    }
  }
}
