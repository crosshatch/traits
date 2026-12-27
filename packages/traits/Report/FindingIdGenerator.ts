import { Context, Layer, MutableRef } from "effect"

import { FindingId } from "./Suspicion.ts"

/** Allocate IDs within one CLI report or across an entire MCP session. */
export class FindingIdGenerator extends Context.Service<FindingIdGenerator, () => FindingId>()(
  "traits/Report/FindingIdGenerator"
) {}

export const layer = Layer.sync(FindingIdGenerator, () => {
  const next = MutableRef.make(1)
  return () => FindingId.make(MutableRef.getAndIncrement(next))
})
