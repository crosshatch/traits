import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import * as String from "effect/String"

import * as FindingStatus from "../Cli/commands/check/FindingStatus.ts"

describe("finding statuses", () => {
  it("styles labels for terminal output", () => {
    const display = { columns: 80, color: true }
    assert.include(FindingStatus.render("Dismissed", display), "\u001B[36mdismissed")
    assert.include(FindingStatus.render("Suspicion", display), "\u001B[31msuspicion")
    assert.include(FindingStatus.render("Incomplete", display), "\u001B[33mincomplete")
    assert.include(FindingStatus.render("Uncertain", display), "\u001B[33muncertain")
  })

  it("defines only the statuses shown, once each and in muted text", () => {
    const display = { columns: 80, color: true }
    const text = FindingStatus.renderDefinitions(["Dismissed", "Suspicion", "Uncertain", "Uncertain"], display)
    assert.include(text, "\u001B[2m")
    assert.deepEqual(String.split(stripVTControlCharacters(text), "\n"), [
      "  Definitions",
      "",
      "  Suspicion  The model found that the code violates the trait.",
      "  Uncertain  The model was unsure whether the trait applies or holds.",
      "  Dismissed  The reviewer marked the suspicion as a false positive."
    ])
    assert.strictEqual(FindingStatus.renderDefinitions([], display), "")
  })

  it("distinguishes passing segments from unfinished checks", () => {
    const text = FindingStatus.renderDefinitions(["Conforming", "NotApplicable", "Incomplete"], {
      columns: undefined,
      color: false
    })
    assert.deepEqual(String.split(text, "\n"), [
      "Definitions",
      "",
      "Conforming      The model found that the code satisfies the trait.",
      "Not applicable  The trait does not apply to this code.",
      "Incomplete      Traits could not finish the check."
    ])
  })
})
