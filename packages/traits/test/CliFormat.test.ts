import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as String from "effect/String"

import * as Display from "../Cli/Display.ts"
import * as Progress from "../Cli/Progress.ts"
import { Spend } from "../Decision/index.ts"
import { Offset, TokenCount, Money, WorkspacePath } from "../schema/index.ts"
import * as Format from "../util/Format.ts"
import { updateRows } from "../util/updateRows.ts"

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
    assert.strictEqual(
      Progress.frame({ name: "Claude Code", ms: 0, columns: 80 }),
      "⠋ Agent (Claude Code) running · 0s"
    )
    assert.strictEqual(
      Progress.frame({ name: "Claude Code", ms: 100, columns: 80 }),
      "⠙ Agent (Claude Code) running · 0s"
    )
    assert.strictEqual(Format.elapsed(59), "59s")
    assert.strictEqual(Format.elapsed(61), "1m 01s")
    assert.strictEqual(Format.elapsed(3723), "1h 02m 03s")
  })

  it("keeps the elapsed time on one line in narrow panes", () => {
    assert.strictEqual(Progress.frame({ name: "Claude Code", ms: 61000, columns: 24 }), "⠋ Agent · 1m 01s")
    assert.strictEqual(Progress.frame({ name: "Claude Code", ms: 61000, columns: 12 }), "⠋ 1m 01s")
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
    assert.strictEqual(updateRows(before, before), "")
    assert.strictEqual(
      updateRows(before, ["1/3", "", "src/a.ts", "⠙ first", "✗ second"]),
      "\u001B[1A\r⠙ first\u001B[K\r\n"
    )
  })

  it("appends rows, removes stale text and returns to the first row on reset", () => {
    const rows = ["header", "file", "check"]
    assert.strictEqual(updateRows([], ["header"]), "\rheader\u001B[K")
    assert.strictEqual(updateRows(["header"], rows), "\r\nfile\u001B[K\r\ncheck\u001B[K")
    assert.strictEqual(updateRows(rows, ["header", "x"]), "\u001B[1A\rx\u001B[K\r\n\u001B[K\u001B[1A")
    assert.strictEqual(updateRows(["header", "x"], []), "\u001B[1A\r\u001B[K\r\n\u001B[K\u001B[1A")
  })

  it("keeps file headings stable and replaces completed suspicions inline", () => {
    assert.strictEqual(
      stripVTControlCharacters(
        Progress.checkFrame({
          done: 1,
          total: 3,
          active,
          tick: 0,
          columns: 80,
          rows: 24,
          recent: [{ trait: WorkspacePath.make("alpha"), segment: { input: { path: "a.ts", content: "x" } } }]
        })
      ),
      "1/3 trait checks\n\na.ts\n  ✗  alpha\n\nsrc/a.ts\n  ⠋  whole file  second\n  ⠋  2:1–2:3     first"
    )
    assert.strictEqual(
      stripVTControlCharacters(
        Progress.checkFrame({ done: 3, total: 3, active: new Set(), tick: 2, columns: 80, rows: 24, recent: [] })
      ),
      "3/3 trait checks"
    )
  })

  it("makes room for other files and the latest suspicion when a file fills the display", () => {
    const frame = stripVTControlCharacters(
      Progress.checkFrame({
        done: 1,
        total: 14,
        active: new Set([
          ...Array.makeBy(12, (i) => ({ trait: WorkspacePath.make(`check-${i}`), segment: { input } })),
          { trait: WorkspacePath.make("another"), segment: { input: { path: "b.ts", content: "x" } } }
        ]),
        tick: 0,
        columns: 80,
        rows: 13,
        recent: [{ trait: WorkspacePath.make("failed"), segment: { input } }]
      })
    )
    assert.include(frame, "+6 running")
    assert.include(frame, "b.ts\n  ⠋  another")
    assert.include(frame, "✗  failed")
    assert.lengthOf(String.split(frame, "\n"), 13)
  })

  it("keeps the counter visible and never leaves an orphaned file heading", () => {
    assert.strictEqual(
      stripVTControlCharacters(
        Progress.checkFrame({ done: 1, total: 3, active, tick: 0, columns: 16, rows: 1, recent: [] })
      ),
      "1/3"
    )
    assert.strictEqual(
      stripVTControlCharacters(
        Progress.checkFrame({ done: 1, total: 3, active, tick: 0, columns: 80, rows: 3, recent: [] })
      ),
      "1/3 trait checks · +2 running"
    )
    assert.strictEqual(
      stripVTControlCharacters(
        Progress.checkFrame({ done: 1, total: 3, active, tick: 1, columns: 16, rows: 4, recent: [] })
      ),
      "1/3\n\nsrc/a.ts\n  ⠙  first"
    )
  })
})

describe("terminal margins", () => {
  it("indents nonempty lines independently of color and leaves pipes flush left", () => {
    const terminal = { columns: 80, color: false }
    const text = "first\n\nsecond\n"
    assert.strictEqual(Display.indent({ display: terminal, text }), "  first\n\n  second\n")
    assert.strictEqual(Display.indent({ display: { columns: undefined, color: false }, text }), text)
  })
})

describe(Spend.render, () => {
  const spend = {
    requests: 2,
    tokens: { input: TokenCount.make(179620), output: TokenCount.make(26354) },
    cost: Money.Usd.make(0.003772),
    unpricedRequests: 0
  }

  it("shows the token breakdown only in verbose mode", () => {
    assert.strictEqual(Spend.render(spend), "$0.003772")
    assert.strictEqual(Spend.render(spend, true), "$0.003772 · 179,620 tokens in · 26,354 out")
  })

  it("distinguishes reported USD costs from missing prices", () => {
    assert.strictEqual(Spend.render({ ...spend, unpricedRequests: 1 }), "$0.003772 (partial)")
    assert.strictEqual(Spend.render({ ...spend, cost: Money.Usd.make(0.02) }), "$0.020000")
    assert.strictEqual(Spend.render({ ...spend, cost: Money.Usd.make(0), unpricedRequests: 2 }), "cost unavailable")
  })
})
