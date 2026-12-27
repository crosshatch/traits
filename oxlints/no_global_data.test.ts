import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noGlobalData } from "./no_global_data.ts"

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } })
const error = (name: string) => ({ messageId: "globalData", data: { name } })

tester.run("no-global-data", noGlobalData, {
  valid: [
    "export const limits = { max: 10 };",
    "export const names = ['a', 'b']; console.log(names.length);",
    "export const cache = new Map(); const copy = new Map(cache); copy.set('a', 1);",
    "export const registry = new Map(); const value = registry.get('a');",
    "const seen = new Set(); export function mark(id) { seen.add(id); }",
    "export { state } from './state.ts';",
    "export const config = loadConfig(); config.port = 1;"
  ],
  invalid: [
    {
      code: "export const registry = new Map(); export function add(k, v) { registry.set(k, v); }",
      errors: [error("registry")]
    },
    { code: "export const queue = []; queue.push(1);", errors: [error("queue")] },
    {
      code: "const state = { user: { name: '' } }; state.user.name = 'x'; export { state };",
      errors: [error("state")]
    },
    { code: "const counters = {}; export default counters; counters.hits++;", errors: [error("counters")] },
    { code: "export const settings = {}; Object.assign(settings, overrides);", errors: [error("settings")] },
    {
      code: "export const flags = {} as Record<string, boolean>; delete flags.beta;",
      errors: [error("flags")]
    },
    { code: "export const items = [] as number[]; (items as number[]).sort();", errors: [error("items")] }
  ]
})
