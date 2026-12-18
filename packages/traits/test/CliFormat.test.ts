import { assert, describe, it } from "@effect/vitest"

import * as DecisionSpend from "../Budget/DecisionSpend.ts"

describe(DecisionSpend.render, () => {
  it("distinguishes reported USD costs from missing prices", () => {
    const spend = { requests: 2, inputTokens: 10, outputTokens: 3, cost: 0.004125, unpricedRequests: 0 }
    assert.include(DecisionSpend.render(spend), "cost: $0.004125 USD")
    assert.include(DecisionSpend.render({ ...spend, unpricedRequests: 1 }), "cost: $0.004125 USD (partial)")
    assert.include(DecisionSpend.render({ ...spend, cost: 0, unpricedRequests: 2 }), "cost: unavailable")
  })
})
