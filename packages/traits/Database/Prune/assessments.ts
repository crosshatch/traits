import { and, eq, gt, notExists, sql } from "drizzle-orm"
import { Array, Effect, Match, Option, pipe, Stream, Schema as S } from "effect"

import * as Input from "../../Input/index.ts"
import { T } from "../../Tables/index.ts"
import * as Trait from "../../Trait/index.ts"
import { CurrentTraitsConfig } from "../../TraitsConfig/index.ts"
import * as JsonString from "../../util/JsonString.ts"
import * as Sqlite from "../Sqlite.ts"

const Page = S.Array(
  S.Struct({
    id: S.Int,
    path: S.String,
    fileDigest: S.String,
    traitPath: S.String,
    criteriaDigest: S.String,
    configured: S.Finite.pipe(S.NullOr)
  })
)

/** Why no check can find a saved assessment. Superseded ones are of another version of a file or trait's criteria. */
export type UnreachableAssessmentReason = "file" | "trait" | "model" | "superseded"

/** How many saved assessments were unreachable for each reason, and how many were kept. */
export type PrunedAssessmentCounts = Record<UnreachableAssessmentReason | "kept", number>

/** Deletes the saved assessments no check of this checkout would find, then unused models. A dry run only counts. */
export const assessments = Effect.fn("Database.Prune.assessments")(function* ({
  dryRun
}: {
  readonly dryRun: boolean
}) {
  const { db, batch } = yield* Sqlite.resolve
  const { models } = yield* CurrentTraitsConfig
  const a = T.assessments
  const configured = db
    .select({ id: T.models.id })
    .from(T.models)
    .where(and(eq(T.models.provider, models.decision.provider), eq(T.models.model, models.decision.model)))
  const inputs = yield* Input.InputResolver
  const traitResolver = yield* Trait.TraitResolver
  const paths = yield* inputs.paths
  const pins = yield* Effect.forEach(paths, (path) => Effect.flatMap(inputs.read(path), Input.pin), { concurrency: 16 })
  const files = new Map<string, string>(Array.map(pins, ({ path, digest }) => [path, digest]))
  const resolved = yield* traitResolver.traits
  const traits = new Map<string, string>(Array.map(resolved, ({ pin }) => [pin.path, pin.digest]))
  const counts: PrunedAssessmentCounts = { file: 0, trait: 0, model: 0, superseded: 0, kept: 0 }
  yield* Stream.paginate(0, (after) =>
    batch([
      db
        .select({
          id: a.id,
          path: a.path,
          fileDigest: a.fileDigest,
          traitPath: a.traitPath,
          criteriaDigest: a.criteriaDigest,
          configured: sql`${a.model} = ${configured}`.as("configured")
        })
        .from(a)
        .where(gt(a.id, after))
        .orderBy(a.id)
        .limit(500)
    ]).pipe(
      Effect.flatMap(([rows]) => pipe(rows, S.decodeUnknownEffect(Page), Effect.mapError(Sqlite.error))),
      Effect.map((rows) => [[rows], Option.map(Array.last(rows), ({ id }) => id)] as const)
    )
  ).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (rows) {
        const unreachable: Array<number> = []
        for (const row of rows) {
          const outcome = Match.value({
            fileDigest: files.get(row.path),
            criteriaDigest: traits.get(row.traitPath)
          }).pipe(
            Match.when({ fileDigest: Match.undefined }, () => "file" as const),
            Match.when({ criteriaDigest: Match.undefined }, () => "trait" as const),
            Match.when(
              () => row.configured !== 1,
              () => "model" as const
            ),
            Match.when({ fileDigest: row.fileDigest, criteriaDigest: row.criteriaDigest }, () => "kept" as const),
            Match.orElse(() => "superseded" as const)
          )
          counts[outcome]++
          if (outcome !== "kept") unreachable.push(row.id)
        }
        if (!dryRun && Array.isArrayNonEmpty(unreachable)) {
          const ids = yield* JsonString.stringifyUnknownEffect(unreachable).pipe(Effect.mapError(Sqlite.error))
          yield* batch([db.delete(a).where(sql`${a.id} in (select value from json_each(${ids}))`)])
        }
      })
    )
  )
  if (!dryRun)
    yield* batch([
      db.delete(T.models).where(notExists(db.select({ id: a.id }).from(a).where(eq(a.model, T.models.id))))
    ])
  return counts
})
