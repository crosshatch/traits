import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import { Array, String } from "effect"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import * as Display from "../Cli/Display.ts"
import * as Progress from "../Cli/Progress.ts"
import { Offset } from "../schema/Offset.ts"
import { TokenCount } from "../schema/TokenCount.ts"
import { Usd } from "../schema/Usd.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as Format from "../util/Format.ts"

describe("count formatting", () => {
  it("groups digits with or without a noun and pluralizes counts other than one", () => {
    assert.strictEqual(Format.count(500_000), "500,000")
    assert.strictEqual(Format.pluralize(0, "token"), "0 tokens")
    assert.strictEqual(Format.pluralize(1, "token"), "1 token")
    assert.strictEqual(Format.pluralize(2_000, "file"), "2,000 files")
  })
})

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

describe("trait check progress", () => {
  const input = { path: "src/a.ts", content: "ab\ncd" }
  const active = new Set([
    { trait: WorkspacePath.make("first"), segment: { input, offsets: { start: Offset.make(3), end: Offset.make(5) } } },
    { trait: WorkspacePath.make("second"), segment: { input } }
  ])

  it("overwrites only changed rows on spinner ticks", () => {
    const before = ["1/3", "", "src/a.ts", "⠋ first", "✗ second"]
    assert.strictEqual(Progress.updateRows(before, before), "")
    assert.strictEqual(
      Progress.updateRows(before, ["1/3", "", "src/a.ts", "⠙ first", "✗ second"]),
      "\u001B[1A\r⠙ first\u001B[K\r\n"
    )
  })

  it("appends rows, removes stale text and returns to the first row on reset", () => {
    const rows = ["header", "file", "check"]
    assert.strictEqual(Progress.updateRows([], ["header"]), "\rheader\u001B[K")
    assert.strictEqual(Progress.updateRows(["header"], rows), "\r\nfile\u001B[K\r\ncheck\u001B[K")
    assert.strictEqual(Progress.updateRows(rows, ["header", "x"]), "\u001B[1A\rx\u001B[K\r\n\u001B[K\u001B[1A")
    assert.strictEqual(Progress.updateRows(["header", "x"], []), "\u001B[1A\r\u001B[K\r\n\u001B[K\u001B[1A")
  })

  it("keeps file headings stable and replaces completed violations inline", () => {
    const failed = { trait: WorkspacePath.make("alpha"), segment: { input: { path: "a.ts", content: "x" } } }
    const frame = Progress.checkFrame(1, 3, active, 0, 80, 24, [failed])
    assert.strictEqual(
      stripVTControlCharacters(frame),
      "1/3 trait checks\n\na.ts\n  ✗  alpha\n\nsrc/a.ts\n  ⠋  whole file  second\n  ⠋  2:1–2:3     first"
    )
    assert.strictEqual(stripVTControlCharacters(Progress.checkFrame(3, 3, new Set(), 2, 80, 24)), "3/3 trait checks")
  })

  it("makes room for other files and the latest violation when a file fills the display", () => {
    const busy = new Set([
      ...Array.makeBy(12, (i) => ({ trait: WorkspacePath.make(`check-${i}`), segment: { input } })),
      { trait: WorkspacePath.make("another"), segment: { input: { path: "b.ts", content: "x" } } }
    ])
    const recent = [{ trait: WorkspacePath.make("failed"), segment: { input } }]
    const frame = stripVTControlCharacters(Progress.checkFrame(1, 14, busy, 0, 80, 13, recent))
    assert.include(frame, "+6 running")
    assert.include(frame, "b.ts\n  ⠋  another")
    assert.include(frame, "✗  failed")
    assert.lengthOf(String.split(frame, "\n"), 13)
  })

  it("keeps the counter visible and never leaves an orphaned file heading", () => {
    assert.strictEqual(stripVTControlCharacters(Progress.checkFrame(1, 3, active, 0, 16, 1)), "1/3")
    assert.strictEqual(
      stripVTControlCharacters(Progress.checkFrame(1, 3, active, 0, 80, 3)),
      "1/3 trait checks · +2 running"
    )
    assert.strictEqual(
      stripVTControlCharacters(Progress.checkFrame(1, 3, active, 1, 16, 4)),
      "1/3\n\nsrc/a.ts\n  ⠙  first"
    )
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
  const spend = {
    requests: 2,
    tokens: { input: TokenCount.make(179620), output: TokenCount.make(26354) },
    cost: Usd.make(0.003772),
    unpricedRequests: 0
  }

  it("shows the token breakdown only in verbose mode", () => {
    assert.strictEqual(DecisionSpend.render(spend), "$0.003772")
    assert.strictEqual(DecisionSpend.render(spend, true), "$0.003772 · 179,620 tokens in · 26,354 out")
  })

  it("distinguishes reported USD costs from missing prices", () => {
    assert.strictEqual(DecisionSpend.render({ ...spend, unpricedRequests: 1 }), "$0.003772 (partial)")
    assert.strictEqual(DecisionSpend.render({ ...spend, cost: Usd.make(0), unpricedRequests: 2 }), "cost unavailable")
  })
})
