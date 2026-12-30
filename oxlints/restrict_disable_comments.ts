import * as Array from "effect/Array"
import { flow, pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as String from "effect/String"
import { defineRule } from "vite-plus/lint/plugins"

const typeAssertionRules: ReadonlySet<string> = new Set([
  "custom/no-chained-type-assertions",
  "effecttsgo/unsafe-effect-type-assertion",
  "typescript/consistent-type-assertions",
  "typescript/no-unsafe-type-assertion"
])

const directive = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?(?=\s|$)(?<rest>.*)$/su

const parse = (comment: string) =>
  pipe(
    Option.fromNullishOr(directive.exec(comment)?.groups?.rest),
    Option.map((rest) => {
      const [list, ...reason] = String.split(rest, /\s--(?:\s|$)/u)
      return {
        rules: pipe(
          String.split(list, ","),
          Array.map(flow(String.trim, String.replace(/^@?typescript-eslint\//u, "typescript/"))),
          Array.filter(String.isNonEmpty)
        ),
        reason: String.trim(Array.join(reason, " -- "))
      }
    })
  )

export const restrictDisableComments = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require lint disable comments to name their rules and give a reason, and disallow inline disables of the type-assertion rules."
    },
    messages: {
      unnamed: "This disable comment names no rule, so it turns off every rule. Name the rules it disables.",
      unreasoned: "Give the reason for this disable after the rule names, as `-- reason`.",
      typeAssertion:
        "Don't disable `{{rule}}` inline. Remove the assertion, or turn the rule off for those files in vite.config.ts."
    },
    schema: []
  },
  create: (context) => ({
    Program: () => {
      for (const comment of context.sourceCode.getAllComments()) {
        for (const { rules, reason } of Option.toArray(parse(comment.value))) {
          if (!Array.isReadonlyArrayNonEmpty(rules)) {
            context.report({ node: comment, messageId: "unnamed" })
          } else if (String.isEmpty(reason)) {
            context.report({ node: comment, messageId: "unreasoned" })
          }
          for (const rule of Array.filter(rules, (rule) => typeAssertionRules.has(rule))) {
            context.report({ node: comment, messageId: "typeAssertion", data: { rule } })
          }
        }
      }
    }
  })
})
