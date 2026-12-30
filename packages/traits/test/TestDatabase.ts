import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as S from "effect/Schema"

import { SegmentAssessment } from "../Assessment/index.ts"
import { Claim, ComparisonStore } from "../Comparison/index.ts"
import { Database, type Migration } from "../Database/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { ModelReferenceFromString } from "../Provider/index.ts"
import { SegmentRow, T } from "../Tables/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as DigestPair from "../util/DigestPair.ts"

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

export const layerFromDirectory = (directory: string, migrations?: ReadonlyArray<Migration>) =>
  LocalDatabase.layerFromDirectory(directory, migrations)

export const layerLockFromDirectory = (directory: string) =>
  ProjectLock.layer.pipe(Layer.provideMerge(layerFromDirectory(directory)))

/** A database of its own in a new temporary directory, kept for the scope. */
export const layerFromTemporaryDirectory = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped()).pipe(
  Effect.map(layerFromDirectory),
  Layer.unwrap
)

/** A saved assessment with its segments, written the way the assessment schema encodes them. */
export type SavedAssessment = Omit<T.assessments["$inferInsert"], "id" | "complete" | "baselined" | "model"> & {
  /** Written as provider/model. */
  readonly model: string
  /** Present, and false, only when some segments of the file are still to be saved. */
  readonly complete?: false
  /** Present, and true, only when the assessment is in the baseline. */
  readonly baselined?: true
  /** The saved segments in the order they are read, which is empty when nothing was assessed. */
  readonly assessment: { readonly segments: ReadonlyArray<typeof SegmentAssessment.Encoded> }
}

export const assessments = Database.use((db) =>
  db.query.assessments
    .findMany({
      columns: { id: false, model: false },
      orderBy: { path: "asc", id: "asc" },
      with: { by: true, segments: { orderBy: { startLine: "asc", startColumn: "asc" } } }
    })
    .pipe(
      Effect.flatMap(
        Effect.forEach(
          Effect.fnUntraced(function* ({ segments, complete, baselined, by, ...row }) {
            const model: string = yield* pipe(by, S.encodeEffect(ModelReferenceFromString))
            return yield* pipe(
              Array.map(segments, SegmentRow.toAssessment),
              S.encodeUnknownEffect(S.Array(SegmentAssessment)),
              Effect.map(
                (encoded) =>
                  ({
                    ...row,
                    model,
                    ...(!complete && { complete }),
                    ...(baselined && { baselined }),
                    assessment: { segments: encoded }
                  }) satisfies SavedAssessment
              )
            )
          }),
          { concurrency: 1 }
        )
      )
    )
)

/** Replaces every saved assessment. */
export const seed = Effect.fn("TestDatabase.seed")(function* (rows: ReadonlyArray<SavedAssessment>) {
  const db = yield* Database
  yield* db.delete(T.models)
  for (const { assessment, model, ...row } of rows) {
    const segments = yield* pipe(assessment.segments, S.decodeEffect(S.Array(SegmentAssessment)))
    const by = yield* pipe(model, S.decodeUnknownEffect(ModelReferenceFromString))
    const [of] = yield* db
      .insert(T.models)
      .values(by)
      .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: by })
      .returning()
    if (of === undefined) {
      continue
    }
    const [saved] = yield* db
      .insert(T.assessments)
      .values({ complete: true, ...row, model: of.id })
      .returning()
    if (saved === undefined || Array.isReadonlyArrayEmpty(segments)) {
      continue
    }
    const rows = Array.map(segments, SegmentRow.fromAssessment)
    yield* db.insert(T.segments).values(Array.map(rows, (row) => ({ assessment: saved.id, ...row })))
  }
})
