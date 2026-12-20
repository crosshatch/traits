import { stripVTControlCharacters } from "node:util"

import { assert, describe, it } from "@effect/vitest"
import { String } from "effect"

import * as FindingStatus from "../Cli/commands/evaluate/FindingStatus.ts"

describe("finding statuses", () => {
  it("styles labels for terminal output", () => {
    const display = { columns: 80, color: true }
    assert.include(FindingStatus.render("Dismissed", display), "\u001B[36mdismissed")
    assert.include(FindingStatus.render("Violation", display), "\u001B[31mviolation")
    assert.include(FindingStatus.render("Incomplete", display), "\u001B[33mincomplete")
    assert.include(FindingStatus.render("Inconclusive", display), "\u001B[33minconclusive")
  })

  it("defines only the statuses shown, once each and in muted text", () => {
    const display = { columns: 80, color: true }
    const text = FindingStatus.renderDefinitions(["Dismissed", "Violation", "Inconclusive", "Inconclusive"], display)
    assert.include(text, "\u001B[2m")
    assert.deepEqual(String.split(stripVTControlCharacters(text), "\n"), [
      "  Definitions",
      "",
      "  Violation     The model found that the code violates the trait.",
      "  Inconclusive  The model was unsure whether the trait applies or holds.",
      "  Dismissed     The reviewer marked the violation as a false positive."
    ])
    assert.strictEqual(FindingStatus.renderDefinitions([], display), "")
  })

  it("distinguishes passing segments from unfinished checks", () => {
    const text = FindingStatus.renderDefinitions(["Compliant", "NotApplicable", "Incomplete"], {
      columns: undefined,
      color: false
    })
    assert.deepEqual(String.split(text, "\n"), [
      "Definitions",
      "",
      "Compliant       The model found that the code satisfies the trait.",
      "Not applicable  The trait does not apply to this code.",
      "Incomplete      Traits could not finish the check."
    ])
  })
})
