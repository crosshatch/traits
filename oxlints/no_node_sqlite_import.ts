import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const SQLITE = /^(?:node:)?sqlite$/u

export const noNodeSqliteImport = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow importing Node's sqlite module in favor of Effect's SQL client services." },
    messages: {
      sqlClient: "Use Effect's SQL client service for SQLite instead of importing `{{source}}` directly."
    },
    schema: []
  },
  create: (context) => ({
    ImportDeclaration: (node: ESTree.ImportDeclaration) => {
      if (SQLITE.test(node.source.value)) {
        context.report({ node: node.source, messageId: "sqlClient", data: { source: node.source.value } })
      }
    }
  })
})
