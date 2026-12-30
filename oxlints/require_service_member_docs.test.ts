import * as String from "effect/String"
import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireServiceMemberDocs } from "./require_service_member_docs.ts"

RuleTester.describe = describe
RuleTester.it = it

const context = 'import { Context } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-service-member-docs",
  requireServiceMemberDocs,
  {
    valid: [
      {
        code: String.stripMargin(`${context}
        |class Journal extends Context.Service<Journal, {
        |/** Whether the journal is on. */
        |readonly enabled: Effect.Effect<boolean>
        |/** Turn the journal on. */
        |readonly enable: Effect.Effect<void>
        |}>()("Journal") {}
        `)
      },
      {
        code: String.stripMargin(`${context}
        |class Database extends Context.Service<Database, Drizzle & {
        |/** The client behind the API. */
        |readonly $client: Client
        |}>()("Database") {}
        `)
      },
      {
        code: String.stripMargin(`${context}
        |interface Members {
        |/** Whether the journal is on. */
        |readonly enabled: boolean
        |}
        |class Journal extends Context.Service<Journal, Members>()("Journal") {}
        `)
      },
      `${context}class Journal extends Context.Service<Journal, Imported>()("Journal") {}`,
      "interface Options { readonly enabled: boolean }"
    ],
    invalid: [
      {
        code: String.stripMargin(`${context}
        |class Journal extends Context.Service<Journal, {
        |/** Whether the journal is on. */
        |readonly enabled: Effect.Effect<boolean>
        |readonly enable: Effect.Effect<void>
        |}>()("Journal") {}
        `),
        errors: [{ messageId: "document", data: { name: "enable" } }]
      },
      {
        code: String.stripMargin(`${context}
        |class Journal extends Context.Service<Journal, {
        |// Whether the journal is on.
        |readonly enabled: Effect.Effect<boolean>
        |/* Turn the journal on. */
        |enable(): Effect.Effect<void>
        |}>()("Journal") {}
        `),
        errors: [
          { messageId: "document", data: { name: "enabled" } },
          { messageId: "document", data: { name: "enable" } }
        ]
      },
      {
        code: String.stripMargin(`${context}
        |export interface Members {
        |readonly enabled: boolean
        |}
        |class Journal extends Context.Service<Journal, Members>()("Journal") {}
        `),
        errors: [{ messageId: "document", data: { name: "enabled" } }]
      },
      {
        code: String.stripMargin(`${context}
        |class Journal extends Context.Tag("Journal")<Journal, {
        |readonly enabled: boolean
        |}>() {}
        `),
        errors: [{ messageId: "document", data: { name: "enabled" } }]
      }
    ]
  }
)
