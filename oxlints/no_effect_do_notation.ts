import { defineRule } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleMemberName } from "./shared/effect_modules.ts"

const doNotation: ReadonlySet<string> = new Set(["Do", "bind", "bindTo", "let"])

/** Ban Effect's do-notation builders in favor of `Effect.gen` or a flat pipe. */
export const noEffectDoNotation = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow `Effect.Do`, `Effect.bind`, `Effect.bindTo` and `Effect.let` do-notation." },
    messages: {
      doNotation:
        "`Effect.{{member}}` builds a record step by step. Write the steps in `Effect.gen` with `yield*`, or as a flat pipe."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      MemberExpression(node) {
        const member = moduleMemberName({ node, names, module: "Effect" })
        if (member !== null && doNotation.has(member)) {
          context.report({ node, messageId: "doNotation", data: { member } })
        }
      }
    }
  }
})
