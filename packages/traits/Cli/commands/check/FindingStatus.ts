import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Record from "effect/Record"
import * as String from "effect/String"

import * as Display from "../../Display.ts"
import * as Table from "../../Table.ts"

export type FindingStatus = keyof typeof statuses
const statuses = {
  Suspicion: { label: "suspicion", color: "red", definition: "The model found that the code violates the trait." },
  Conforming: { label: "conforming", color: "green", definition: "The model found that the code satisfies the trait." },
  NotApplicable: { label: "not-applicable", color: "dim", definition: "The trait does not apply to this code." },
  Incomplete: { label: "incomplete", color: "yellow", definition: "Traits could not finish the check." },
  Uncertain: {
    label: "uncertain",
    color: "yellow",
    definition: "The model was unsure whether the trait applies or holds."
  },
  Dismissed: {
    label: "dismissed",
    color: "cyan",
    definition: "The reviewer marked the suspicion as a false positive."
  }
} as const

export const render = (status: FindingStatus, display: Display.Display) => {
  const { label, color } = statuses[status]
  return Display.style({ display, color, text: label })
}

export const renderDefinitions = (shown: ReadonlyArray<FindingStatus>, display: Display.Display) => {
  if (Array.isReadonlyArrayEmpty(shown)) {
    return ""
  }
  const unique = new Set(shown)
  // oxlint-disable-next-line custom/no-single-use-local-bindings -- The table infers its row type from bound rows, not from an inline filter.
  const entries = Array.filter(Record.toEntries(statuses), ([status]) => unique.has(status))
  const body = Table.render({
    rows: entries,
    display,
    columns: [
      { cell: ([, { label }]) => pipe(label, String.replace("-", " "), String.capitalize) },
      { cell: ([, { definition }]) => definition }
    ]
  })
  return Display.style({
    display,
    color: "dim",
    text: `${Display.indent({ display, text: "Definitions" })}\n\n${body}`
  })
}
