import * as Array from "effect/Array"
import { defineRule } from "vite-plus/lint/plugins"

import { declaredTable, tableFactories } from "./shared/drizzle_tables.ts"

/** Allow a file to declare at most one Drizzle table. */
export const oneTablePerFile = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow declaring more than one Drizzle table in a file." },
    messages: {
      second: "`{{first}}` is already declared in this file. Give `{{name}}` a file of its own beside it."
    }
  },
  create(context) {
    const program = context.sourceCode.ast
    const factories = tableFactories(program)
    return {
      Program() {
        const [first, ...rest] = Array.flatMap(program.body, (statement) => {
          const name = declaredTable(statement, factories)
          return name === null ? [] : [name]
        })
        if (first === undefined) {
          return
        }
        for (const name of rest) {
          context.report({ node: name, messageId: "second", data: { first: first.name, name: name.name } })
        }
      }
    }
  }
})
