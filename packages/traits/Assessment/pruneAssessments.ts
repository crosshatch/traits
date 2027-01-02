import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Stream from "effect/Stream"

import deleteUnusedModels from "../Database/deleteUnusedModels.sql"
import findModel from "../Database/findModel.sql"
import * as Database from "../Database/index.ts"
import * as Input from "../Input/index.ts"
import { FilePin } from "../schema/index.ts"
import { pinnedSegments } from "../Segmentation/pinnedSegments.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import deleteDecisions from "./deleteDecisions.sql"
import deleteOverrides from "./deleteOverrides.sql"
import deleteUnusedBoundaries from "./deleteUnusedBoundaries.sql"
import deleteUnusedCriteria from "./deleteUnusedCriteria.sql"
import deleteUnusedSegments from "./deleteUnusedSegments.sql"
import pageDecisions from "./pageDecisions.sql"
import pageOverrides from "./pageOverrides.sql"

/** Why no check can find a saved decision or pass. Superseded ones are of a segment no checked file has now, or of criteria no trait holds now. */
export type UnreachableAssessmentReason = "file" | "model" | "superseded"

/** How many saved decisions and passes were unreachable for each reason, and how many were kept. */
export type PrunedAssessmentCounts = Record<UnreachableAssessmentReason | "kept", number>

/** Deletes the saved decisions and passes no check of this checkout would find, then the segments, criteria and models nothing saved refers to. A dry run may refresh segment boundaries but deletes nothing. */
export const pruneAssessments = Effect.fn("Assessment.pruneAssessments")(function* ({
  dryRun
}: {
  readonly dryRun: boolean
}) {
  const { models } = yield* CurrentTraitsConfig
  const { paths, resolved, configured } = yield* Effect.all(
    { paths: Input.select, resolved: Trait.traits, configured: Database.run(findModel, models.decision) },
    { concurrency: "unbounded" }
  )
  const files = new Set<string>(paths)
  const segments = new Set<string>()
  yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (path) {
      const input = yield* Input.read(path)
      const file = yield* FilePin.fromInput(input)
      yield* pinnedSegments(input, file).pipe(
        Stream.runForEach(({ pin }) => Effect.sync(() => segments.add(`${pin.digest}:${pin.path}`)))
      )
    }),
    { concurrency: 16, discard: true }
  )
  const criteria = new Set<string>(Array.map(resolved, (trait) => trait.pin.digest))
  const counts: PrunedAssessmentCounts = { file: 0, model: 0, superseded: 0, kept: 0 }
  const classify = (row: { readonly path: string; readonly segment: string; readonly criteria: string }) =>
    Match.value({
      checked: files.has(row.path),
      held: segments.has(`${row.segment}:${row.path}`) && criteria.has(row.criteria)
    }).pipe(
      Match.when({ checked: false }, () => "file" as const),
      Match.when({ held: true }, () => "kept" as const),
      Match.orElse(() => "superseded" as const)
    )
  yield* Stream.paginate(0, (after) =>
    Database.run(pageDecisions, { after }).pipe(
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable: Array<{ readonly id: number }> = []
        for (const row of rows) {
          const reached = classify(row)
          const outcome = reached !== "file" && row.model !== configured?.id ? "model" : reached
          counts[outcome]++
          if (outcome !== "kept") {
            unreachable.push({ id: row.id })
          }
        }
        if (!dryRun && Array.isArrayNonEmpty(unreachable)) {
          yield* Database.run(deleteDecisions, { ids: unreachable })
        }
      })
    )
  )
  yield* Stream.paginate(0, (after) =>
    Database.run(pageOverrides, { after }).pipe(
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable: Array<{ readonly id: number }> = []
        for (const row of rows) {
          const outcome = classify(row)
          counts[outcome]++
          if (outcome !== "kept") {
            unreachable.push({ id: row.id })
          }
        }
        if (!dryRun && Array.isArrayNonEmpty(unreachable)) {
          yield* Database.run(deleteOverrides, { ids: unreachable })
        }
      })
    )
  )
  if (!dryRun) {
    yield* Effect.all(
      [
        Database.run(deleteUnusedSegments).pipe(Effect.andThen(Database.run(deleteUnusedBoundaries))),
        Database.run(deleteUnusedCriteria),
        Database.run(deleteUnusedModels)
      ],
      { concurrency: "unbounded", discard: true }
    ).pipe(Database.transaction)
  }
  return counts
})
