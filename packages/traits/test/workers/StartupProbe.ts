import { registerHooks } from "node:module"

import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"

import * as OfflineProvider from "./OfflineProvider.ts"

const loaded = new Set<string>()
registerHooks({
  load(url, context, next) {
    if (String.startsWith(url, "file:")) {
      loaded.add(url)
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
  process.stderr.write(`peak=${process.resourceUsage().maxRSS} loaded=${Array.join(loaded, ",")}\n`)
})
