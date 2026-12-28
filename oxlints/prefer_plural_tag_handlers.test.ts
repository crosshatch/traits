import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferPluralTagHandlers } from "./prefer_plural_tag_handlers.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Effect, Layer, Match, Stream } from "effect"\n'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-plural-tag-handlers",
  preferPluralTagHandlers,
  {
    valid: [
      `${imports}const handled = program.pipe(Effect.catchTags({ QuitError: () => Effect.interrupt }))`,
      `${imports}const layer = Layer.catchTag(live, "DatabaseError", () => Layer.empty)`,
      `${imports}const describe = Match.type<Change>().pipe(Match.tag("Added", "Changed", refresh), Match.exhaustive)`,
      `${imports}const describe = Match.type<Change>().pipe(Match.tags({ Removed: forget }), Match.exhaustive)`,
      `${imports}const describe = Match.type<Change>().pipe(Match.tagsExhaustive({ Removed: forget }))`,
      "const handled = Other.catchTag(program, handler)"
    ],
    invalid: [
      {
        code: `${imports}const handled = program.pipe(Effect.catchTag("QuitError", () => Effect.interrupt))`,
        errors: [{ messageId: "catchTags", data: { module: "Effect" } }]
      },
      {
        code: `${imports}const handled = Stream.catchTag(stream, "QuitError", () => Stream.empty)`,
        errors: [{ messageId: "catchTags", data: { module: "Stream" } }]
      },
      {
        code: `${imports}const describe = Match.type<Change>().pipe(Match.tag("Removed", forget), Match.exhaustive)`,
        errors: [{ messageId: "matchTags" }]
      }
    ]
  }
)
