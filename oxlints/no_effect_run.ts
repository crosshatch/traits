import { defineRule } from "vite-plus/lint/plugins"

import { collectEffectModuleNames, moduleCallName } from "./shared/effect_modules.ts"

const runners: ReadonlySet<string> = new Set([
  "runFork",
  "runForkWith",
  "runPromise",
  "runPromiseExit",
  "runPromiseExitWith",
  "runPromiseWith",
  "runSync",
  "runSyncExit",
  "runSyncExitWith",
  "runSyncWith"
])

/** Ban running Effects in place; library code returns Effects and entrypoints run them with a runtime. */
export const noEffectRun = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Effect.runSync, runPromise and runFork, and their *With variants, which execute an Effect outside the program's runtime."
    },
    messages: {
      run: "`Effect.{{runner}}` runs this Effect in place. Return the Effect instead, and run the program once at its entrypoint with `NodeRuntime.runMain`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const runner = moduleCallName({ node, names, module: "Effect" })
        if (runner !== null && runners.has(runner)) {
          context.report({ node, messageId: "run", data: { runner } })
        }
      }
    }
  }
})
