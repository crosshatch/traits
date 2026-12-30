import { pipe } from "effect/Function"
import * as String from "effect/String"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const INDEX_FILE = /(?:^|[/\\])index\.[cm]?[jt]sx?$/u

export const noDefinitionsInIndex = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require an index file to contain nothing but re-exports of modules in its own directory." },
    messages: {
      reexport:
        "An index file only re-exports other modules. Move this into a module named for what it defines and re-export it from here.",
      foreign:
        "An index file re-exports only modules in its own directory. Import this where it is used, from the directory that defines it."
    },
    schema: []
  },
  create: (context) =>
    INDEX_FILE.test(context.filename)
      ? {
          Program: (program: ESTree.Program) => {
            for (const statement of program.body) {
              const source =
                statement.type === "ExportAllDeclaration" ||
                (statement.type === "ExportNamedDeclaration" &&
                  statement.source !== null &&
                  statement.declaration === null)
                  ? statement.source
                  : undefined
              if (source === undefined || source === null) {
                context.report({ node: statement, messageId: "reexport" })
              } else if (!pipe(source.value, String.startsWith("./"))) {
                context.report({ node: source, messageId: "foreign" })
              }
            }
          }
        }
      : {}
})
