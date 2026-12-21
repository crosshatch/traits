import { NodeServices } from "@effect/platform-node"
import { Array, Effect, FileSystem, Layer, pipe, Schema as S } from "effect"

import * as Assessment from "../Assessment/index.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import * as Database from "../Database/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import { T } from "../Tables/index.ts"
import * as SegmentRow from "../Tables/SegmentRow.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"

export const layerAt = (directory: string) =>
  Layer.effect(Database.Database, Database.openAt(directory)).pipe(Layer.provide(NodeServices.layer))

export const lockAt = (directory: string) => ProjectLock.layer.pipe(Layer.provideMerge(layerAt(directory)))

export const storeAt = (directory: string) => AssessmentStore.layer.pipe(Layer.provideMerge(layerAt(directory)))

/** The state store over a database in a new temporary directory, kept for the scope. */
export const store = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const directory = yield* fs.makeTempDirectoryScoped()
  return yield* Layer.build(storeAt(directory))
})

/** A state store that has saved nothing and saves nothing. */
export const noStore = Layer.succeed(AssessmentStore.AssessmentStore, {
  lookup: () => Effect.succeed(() => undefined),
  record: () => Effect.void,
  dismiss: () => Effect.succeed([])
})

/** A saved assessment with its segments, written the way the assessment schema encodes them. */
export type Saved = Omit<T.assessments["$inferInsert"], "id" | "complete" | "model"> & {
  /** Written as provider/model. */
  readonly model: string
  /** Present, and false, only when some segments of the file are still to be saved. */
  readonly complete?: false
  readonly assessment: { readonly segments: ReadonlyArray<typeof Assessment.SegmentAssessment.Encoded> }
}

export const assessments = Database.Database.use((db) =>
  db.query.assessments
    .findMany({
      columns: { id: false, model: false },
      orderBy: { path: "asc", traitPath: "asc", id: "asc" },
      with: { by: true, segments: { orderBy: { startLine: "asc", startColumn: "asc" } } }
    })
    .pipe(
      Effect.flatMap(
        Effect.forEach(
          Effect.fnUntraced(function* ({ segments, complete, by, ...row }) {
            const model: string = yield* pipe(by, S.encodeEffect(DecisionModelFromString))
            return {
              ...row,
              model,
              ...(!complete && { complete }),
              assessment: {
                segments: yield* pipe(
                  Array.map(segments, SegmentRow.toAssessment),
                  S.encodeUnknownEffect(S.Array(Assessment.SegmentAssessment))
                )
              }
            } satisfies Saved
          }),
          { concurrency: 1 }
        )
      ),
      Effect.orDie
    )
)

/** Replaces every saved assessment. */
export const seed = Effect.fn("TestDatabase.seed")(function* (rows: ReadonlyArray<Saved>) {
  const db = yield* Database.Database
  yield* db.delete(T.models)
  for (const { assessment, model, ...row } of rows) {
    const segments = yield* pipe(assessment.segments, S.decodeEffect(S.Array(Assessment.SegmentAssessment)))
    const by = yield* pipe(model, S.decodeUnknownEffect(DecisionModelFromString))
    const [of] = yield* db
      .insert(T.models)
      .values(by)
      .onConflictDoUpdate({ target: [T.models.provider, T.models.model], set: by })
      .returning()
    if (of === undefined) continue
    const [saved] = yield* db
      .insert(T.assessments)
      .values({ complete: true, ...row, model: of.id })
      .returning()
    if (saved === undefined || segments.length === 0) continue
    const rows = Array.map(segments, SegmentRow.fromAssessment)
    yield* db.insert(T.segments).values(Array.map(rows, (row) => ({ assessment: saved.id, ...row })))
  }
}, Effect.orDie)
