import { and, eq, gt, inArray, notExists } from "drizzle-orm"
import { Array, Effect, Match, Option, Stream } from "effect"

import * as Input from "../../Input/index.ts"
import { T } from "../../Tables/index.ts"
import * as Trait from "../../Trait/index.ts"
import { CurrentTraitsConfig } from "../../TraitsConfig/index.ts"
import { attempt, Database } from "../Database.ts"

/** Why no evaluation of this checkout can find a saved assessment. Superseded ones are of another version of a file or trait. */
export type UnreachableAssessmentReason = "file" | "trait" | "model" | "superseded"

/** How many saved assessments were unreachable for each reason, and how many were kept. */
export type PrunedAssessmentCounts = Record<UnreachableAssessmentReason | "kept", number>

const pageSize = 500

/**
 * Deletes every saved assessment that an evaluation of this checkout would not find, with its segments, then the
 * models left with none. What is kept is of the configured model and the current version of a checked file and of a
 * trait. A dry run only counts them.
 */
export const assessments = Effect.fn("Database.Prune.assessments")(function* ({
  dryRun
}: {
  readonly dryRun: boolean
}) {
  const db = yield* Database
  const { models } = yield* CurrentTraitsConfig
  const inputs = yield* Input.InputResolver
  const traitResolver = yield* Trait.TraitResolver
  const paths = yield* inputs.paths
  const pins = yield* Effect.forEach(paths, (path) => Effect.flatMap(inputs.read(path), Input.pin), { concurrency: 16 })
  const files = new Map<string, string>(Array.map(pins, ({ path, digest }) => [path, digest]))
  const resolved = yield* traitResolver.traits
  const traits = new Map<string, string>(Array.map(resolved, ({ file }) => [file.path, file.digest]))
  const [configured] = yield* db
    .select({ id: T.models.id })
    .from(T.models)
    .where(and(eq(T.models.provider, models.decision.provider), eq(T.models.model, models.decision.model)))
  const counts: PrunedAssessmentCounts = { file: 0, trait: 0, model: 0, superseded: 0, kept: 0 }
  yield* Stream.paginate(0, (after) =>
    db
      .select()
      .from(T.assessments)
      .where(gt(T.assessments.id, after))
      .orderBy(T.assessments.id)
      .limit(pageSize)
      .pipe(Effect.map((rows) => [[rows], Option.map(Array.last(rows), ({ id }) => id)] as const))
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable: Array<number> = []
        for (const row of rows) {
          const outcome = Match.value({
            fileDigest: files.get(row.path),
            traitDigest: traits.get(row.traitPath)
          }).pipe(
            Match.when({ fileDigest: Match.undefined }, () => "file" as const),
            Match.when({ traitDigest: Match.undefined }, () => "trait" as const),
            Match.when(
              () => row.model !== configured?.id,
              () => "model" as const
            ),
            Match.when({ fileDigest: row.fileDigest, traitDigest: row.traitDigest }, () => "kept" as const),
            Match.orElse(() => "superseded" as const)
          )
          counts[outcome]++
          if (outcome !== "kept") unreachable.push(row.id)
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
        notExists(db.select({ id: T.assessments.id }).from(T.assessments).where(eq(T.assessments.model, T.models.id)))
      )
  }
  return counts
}, attempt)
