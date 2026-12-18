import { assert, describe, it } from "@effect/vitest"

import * as DecisionSpend from "../Budget/DecisionSpend.ts"
import * as Display from "../Cli/Display.ts"
import * as Progress from "../Cli/Progress.ts"

describe("agent progress", () => {
  it("advances the spinner and keeps long waits readable", () => {
    assert.strictEqual(Progress.frame("Claude Code", 0, 80), "⠋ Agent (Claude Code) running · 0s")
    assert.strictEqual(Progress.frame("Claude Code", 100, 80), "⠙ Agent (Claude Code) running · 0s")
    assert.strictEqual(Progress.elapsed(59), "59s")
    assert.strictEqual(Progress.elapsed(61), "1m 01s")
    assert.strictEqual(Progress.elapsed(3723), "1h 02m 03s")
  })

  it("keeps the elapsed time on one line in narrow panes", () => {
    assert.strictEqual(Progress.frame("Claude Code", 61000, 24), "⠋ Agent · 1m 01s")
    assert.strictEqual(Progress.frame("Claude Code", 61000, 12), "⠋ 1m 01s")
  })
})

describe("terminal margins", () => {
  it("indents nonempty lines independently of color and leaves pipes flush left", () => {
    const terminal = { columns: 80, color: false }
    const text = "first\n\nsecond\n"
    assert.strictEqual(Display.indent(terminal, text), "  first\n\n  second\n")
    assert.strictEqual(Display.indent(terminal, text, true), "    first\n\n    second\n")
    assert.strictEqual(Display.indent({ columns: undefined, color: false }, text, true), text)
  })
})

describe(DecisionSpend.render, () => {
  const spend = { requests: 2, inputTokens: 179620, outputTokens: 26354, cost: 0.003772, unpricedRequests: 0 }

  it("shows the token breakdown only in verbose mode", () => {
    assert.strictEqual(DecisionSpend.render(spend), "205,974 tokens · $0.003772")
    assert.strictEqual(DecisionSpend.render(spend, true), "205,974 tokens (179,620 in · 26,354 out) · $0.003772")
  })

  it("distinguishes reported USD costs from missing prices", () => {
    assert.strictEqual(DecisionSpend.render({ ...spend, unpricedRequests: 1 }), "205,974 tokens · $0.003772 (partial)")
    assert.strictEqual(
      DecisionSpend.render({ ...spend, cost: 0, unpricedRequests: 2 }),
      "205,974 tokens · cost unavailable"
    )
  })
})
