import { Array } from "effect"

import type { IncompleteReason } from "../Evaluation/index.ts"
import type { Location } from "../schema/Location.ts"
import type { Report } from "./Report.ts"

const messages: Record<IncompleteReason["_tag"], string> = {
  BudgetExhausted: "The evaluation budget was exhausted.",
  ModelUnavailable: "The decision model is unavailable.",
  ModelRateLimited:
    "The decision model's provider is limiting the rate of requests. Lower concurrency in traits.json if this persists.",
  RequestRejected:
    "The decision model's provider rejected the request, and will again until the file or the configured model changes.",
  ModelTimeout: "The decision model timed out.",
  InvalidModelResponse: "The decision model returned an invalid response.",
  PreludeFailed: "The agent could not complete the trait prelude."
}

const at = (path: string, location?: Location) =>
  location === undefined
    ? path
    : `${path}:${location.start.line}:${location.start.column}-${location.end.line}:${location.end.column}`

/** Format findings and unfinished checks separately so an incomplete run cannot look clean. */
export const render = ({ files }: Report): string => {
  const lines: Array<string> = []
  for (const { path, violations, incomplete } of files) {
    for (const { trait, location } of violations ?? []) {
      lines.push(`${at(path, location)}  violation  ${trait}`)
    }
    for (const { trait, reason } of incomplete ?? []) {
      lines.push(`${path}  incomplete  ${trait} — ${messages[reason._tag]}`)
    }
  }
  return Array.join(lines, "\n")
}
