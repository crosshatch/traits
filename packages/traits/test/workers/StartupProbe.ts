import { registerHooks } from "node:module"

import * as Predicate from "effect/Predicate"

import * as OfflineProvider from "./OfflineProvider.ts"

const loaded = new Set<string>()
registerHooks({
  load(url, context, next) {
    const dependency =
      /\/node_modules\/(?<name>gpt-tokenizer|oxc-parser|@effect\/ai-(?:openai|cloudflare|openrouter))\//u.exec(url)
        ?.groups?.name
    if (dependency !== undefined) {
      loaded.add(dependency)
    }
    return next(url, context)
  }
})
globalThis.fetch = (request) => {
  const { hostname } = new URL(Predicate.hasProperty(request, "url") ? request.url : request)
  if (hostname === "registry.npmjs.org") {
    loaded.add("registry")
  }
  return OfflineProvider.fetch(request)
}
process.on("exit", () => {
  let names = ""
  for (const name of loaded) {
    names += `${name},`
  }
  process.stderr.write(`peak=${process.resourceUsage().maxRSS} loaded=${names}\n`)
})
