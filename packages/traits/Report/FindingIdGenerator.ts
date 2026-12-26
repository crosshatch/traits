import { Context, Layer } from "effect"

import { FindingId } from "./Deviation.ts"

/** Allocate IDs within one CLI report or across an entire MCP session. */
export class FindingIdGenerator extends Context.Service<FindingIdGenerator, () => FindingId>()(
  "traits/Report/FindingIdGenerator"
) {}

export const layer = Layer.sync(FindingIdGenerator, () => {
  let next = 1
  return () => FindingId.make(next++)
})
