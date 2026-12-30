import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import * as String from "effect/String"

import * as Input from "../Input/index.ts"
import { FilePin, type WorkspacePath } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as Format from "../util/Format.ts"
import { Findings } from "./Findings.ts"
import type { Snapshot } from "./Snapshot.ts"

const shown = 10

/** The sorted paths the snapshot no longer describes: files it read that have since changed or gone, traits whose criteria changed, came or went, and, unless the check was narrowed to some files, selected files it never saw. */
export const paths = Effect.fn("Drift.paths")(function* (snapshot: Snapshot) {
  const { concurrency } = yield* TraitsConfig.CurrentTraitsConfig
  const [selected, changed, resolved] = yield* Effect.all(
    [
      Input.select,
      Effect.filter(
        snapshot.files,
        Effect.fnUntraced(function* (file) {
          const input = yield* Effect.result(Input.read(file.path))
          if (Result.isFailure(input)) {
            return true
          }
          const current = yield* FilePin.fromInput(input.success)
          return current.digest !== file.digest
        }),
        { concurrency }
      ),
      Trait.traits
    ],
    { concurrency: "unbounded" }
  )
  const before = new Map(Array.map(snapshot.checkContext.traits, ({ pin }) => [pin.path, pin.digest] as const))
  const now = new Map(Array.map(resolved, ({ pin }) => [pin.path, pin.digest] as const))
  const traits = Array.filter(
    Array.dedupe([...before.keys(), ...now.keys()]),
    (path) => before.get(path) !== now.get(path)
  )
  const known = new Set<WorkspacePath>([
    ...Array.map(snapshot.files, (file) => file.path),
    ...Array.map(snapshot.excluded, (exclusion) => exclusion.path)
  ])
  const added = snapshot.narrowed?.files === undefined ? Array.filter(selected, (path) => !known.has(path)) : []
  return Array.sort(Array.dedupe([...Array.map(changed, (file) => file.path), ...traits, ...added]), String.Order)
})

/** What to tell an agent when the latest check no longer covers the workspace: the files changed since, and that the check was narrowed. Undefined before the first check and while it still holds. */
export const warning = Effect.gen(function* () {
  const findings = yield* Findings
  const snapshot = findings.snapshot()
  if (snapshot === undefined) {
    return undefined
  }
  const drifted = yield* paths(snapshot)
  const notices: Array<string> = []
  if (Array.isArrayNonEmpty(drifted)) {
    const rest = drifted.length - shown
    notices.push(
      `${Format.pluralize(drifted.length, "file")} changed since the latest check and ${drifted.length === 1 ? "is" : "are"} unchecked: ${Array.join(Array.take(drifted, shown), ", ")}${rest > 0 ? ` and ${Format.count(rest)} more` : ""}. Call check before reporting completion.`
    )
  }
  if (snapshot.narrowed !== undefined) {
    notices.push(
      "The latest check was narrowed and says nothing about the other files and traits. Finish with a check that gives neither files nor traits."
    )
  }
  return Array.isArrayNonEmpty(notices) ? Array.join(notices, " ") : undefined
}).pipe(Effect.provide([TraitsConfig.layer, TraitsLock.layer]), Effect.withSpan("Drift.warning"))
