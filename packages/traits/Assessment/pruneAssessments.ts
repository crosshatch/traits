import { and, eq, gt, inArray, notExists } from "drizzle-orm"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Stream from "effect/Stream"

import { attempt, Database, findModel } from "../Database/index.ts"
import * as Input from "../Input/index.ts"
import { FilePin } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"

/** Why no check can find a saved assessment. Superseded ones are of another version of a file, or of criteria no trait holds now. */
export type UnreachableAssessmentReason = "file" | "model" | "superseded"

/** How many saved assessments were unreachable for each reason, and how many were kept. */
export type PrunedAssessmentCounts = Record<UnreachableAssessmentReason | "kept", number>

/** Deletes the saved assessments no check of this checkout would find, then the models nothing saved came from. A dry run only counts. */
export const pruneAssessments = Effect.fn("Assessment.pruneAssessments")(function* ({
  dryRun
}: {
  readonly dryRun: boolean
}) {
  const db = yield* Database
  const { models } = yield* CurrentTraitsConfig
  const [pins, resolved, configured] = yield* Effect.all(
    [
      Input.select.pipe(
        Effect.flatMap(
          Effect.forEach((path) => Effect.flatMap(Input.read(path), FilePin.fromInput), { concurrency: 16 })
        )
      ),
      Trait.traits,
      findModel(models.decision)
    ],
    { concurrency: "unbounded" }
  )
  const files = new Map<string, string>(Array.map(pins, (pin) => [pin.path, pin.digest]))
  const criteria = new Set<string>(Array.map(resolved, (trait) => trait.pin.digest))
  const counts: PrunedAssessmentCounts = { file: 0, model: 0, superseded: 0, kept: 0 }
  yield* Stream.paginate(0, (after) =>
    db
      .select()
      .from(T.assessments)
      .where(gt(T.assessments.id, after))
      .orderBy(T.assessments.id)
      .limit(500)
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), (row) => row.id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable: Array<number> = []
        for (const row of rows) {
          const outcome = Match.value({
            fileDigest: files.get(row.path),
            held: criteria.has(row.criteriaDigest)
          }).pipe(
            Match.when({ fileDigest: Match.undefined }, () => "file" as const),
            Match.when(
              () => row.model !== configured?.id,
              () => "model" as const
            ),
            Match.when({ fileDigest: row.fileDigest, held: true }, () => "kept" as const),
            Match.orElse(() => "superseded" as const)
          )
          counts[outcome]++
          if (outcome !== "kept") {
            unreachable.push(row.id)
          }
        }
        if (!dryRun && Array.isArrayNonEmpty(unreachable)) {
          yield* db.delete(T.assessments).where(inArray(T.assessments.id, unreachable))
        }
      })
    )
  )
  if (!dryRun) {
    yield* db
      .delete(T.models)
      .where(
        and(
          notExists(
            db.select({ id: T.assessments.id }).from(T.assessments).where(eq(T.assessments.model, T.models.id))
          ),
          notExists(db.select({ id: T.comparisons.id }).from(T.comparisons).where(eq(T.comparisons.model, T.models.id)))
        )
      )
  }
  return counts
}, attempt)
