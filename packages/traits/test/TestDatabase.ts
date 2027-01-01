import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"

import { SegmentAssessment, SegmentRow } from "../Assessment/index.ts"
import insertSegments from "../Assessment/insertSegments.sql"
import { Claim, ComparisonStore } from "../Comparison/index.ts"
import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import { LocalDatabase } from "../Local/index.ts"
import insertAssessment from "../Local/insertAssessment.sql"
import * as ProjectLock from "../ProjectLock/index.ts"
import { ModelReferenceFromString } from "../Provider/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as DigestPair from "../util/DigestPair.ts"
import countRows from "./countRows.sql"
import listAssessments from "./listAssessments.sql"
import listSegments from "./listSegments.sql"

/** Let file checks run without asking the model to compare traits. */
export const seedDistinctComparisons = Effect.gen(function* () {
  const { models } = yield* CurrentTraitsConfig
  const traits = yield* Trait.traits
  const claims = yield* Effect.forEach(traits, (trait) => Claim.fromTrait(trait.content), { concurrency: "unbounded" })
  yield* ComparisonStore.record(
    models.decision,
    Array.flatMap(claims, (first, index) =>
      Array.map(Array.drop(claims, index + 1), (second) => ({
        pair: DigestPair.make(first.digest, second.digest),
        answer: { relation: "distinct" as const, probability: 1 }
      }))
    )
  )
})

/** The copies of stores from before their upgrades go to a directory of the layer's own, not the user's. */
export const layerFromDirectory = (directory: string, migrations?: ReadonlyArray<Database.Migration>) =>
  LocalDatabase.layerFromDirectory(directory, migrations).pipe(
    Layer.provideMerge(
      Layer.effect(
        Database.BackupDirectory,
        FileSystem.FileSystem.use((fs) => Effect.map(fs.makeTempDirectoryScoped(), Effect.succeed))
      )
    )
  )

export const layerLockFromDirectory = (directory: string) =>
  ProjectLock.layer.pipe(Layer.provideMerge(layerFromDirectory(directory)))

/** A database of its own in a new temporary directory, kept for the scope. */
export const layerFromTemporaryDirectory = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped()).pipe(
  Effect.map(layerFromDirectory),
  Layer.unwrap
)

/** A saved assessment with its segments, written the way the assessment schema encodes them. */
export interface SavedAssessment {
  readonly path: string
  readonly fileDigest: string
  readonly criteriaDigest: string
  /** Written as provider/model. */
  readonly model: string
  /** Present, and false, only when some segments of the file are still to be saved. */
  readonly complete?: false
  /** Present, and true, only when the assessment is in the baseline. */
  readonly baselined?: true
  /** The saved segments in the order they are read, which is empty when nothing was assessed. */
  readonly assessment: { readonly segments: ReadonlyArray<typeof SegmentAssessment.Encoded> }
}

/** How many rows each table holds. */
export const counts = Database.run(countRows)

/** How many rows a table holds. */
export const count = (table: keyof Effect.Success<typeof counts>) => Effect.map(counts, (rows) => rows[table])

export const assessments = Database.run(listAssessments).pipe(
  Effect.flatMap(
    Effect.forEach(
      Effect.fnUntraced(function* ({ id, complete, baselined, provider, model, ...row }) {
        const segments = yield* Database.run(listSegments, { assessment: id })
        const reference: string = yield* pipe({ provider, model }, S.encodeUnknownEffect(ModelReferenceFromString))
        return {
          ...row,
          model: reference,
          ...(!complete && { complete }),
          ...(baselined && { baselined }),
          assessment: {
            segments: yield* pipe(
              Array.map(segments, SegmentRow.toAssessment),
              S.encodeUnknownEffect(S.Array(SegmentAssessment))
            )
          }
        } satisfies SavedAssessment
      }),
      { concurrency: 1 }
    )
  )
)

/** Replaces every saved assessment. */
export const seed = Effect.fn("TestDatabase.seed")(function* (rows: ReadonlyArray<SavedAssessment>) {
  const db = yield* SqlClient.SqlClient
  yield* db`DELETE FROM models`
  for (const { assessment, model, complete, baselined, ...row } of rows) {
    const segments = yield* pipe(assessment.segments, S.decodeEffect(S.Array(SegmentAssessment)))
    const { id } = yield* pipe(
      model,
      S.decodeUnknownEffect(ModelReferenceFromString),
      Effect.flatMap((reference) => Database.run(saveModel, reference))
    )
    const saved = yield* Database.run(insertAssessment, {
      ...row,
      model: id,
      complete: Number(complete ?? true),
      baselined: Number(baselined ?? false)
    })
    if (saved === null || !Array.isReadonlyArrayNonEmpty(segments)) {
      continue
    }
    yield* Database.run(insertSegments, {
      segments: Array.map(segments, (segment) => ({ assessment: saved.id, ...SegmentRow.fromAssessment(segment) }))
    })
  }
})
