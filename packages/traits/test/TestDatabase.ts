import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"

import { scoresFromProbabilities, type SegmentScores } from "../Assessment/index.ts"
import saveCriteria from "../Assessment/saveCriteria.sql"
import saveSegments from "../Assessment/saveSegments.sql"
import { Claim, ComparisonStore } from "../Comparison/index.ts"
import * as Database from "../Database/index.ts"
import saveModel from "../Database/saveModel.sql"
import { LocalDatabase } from "../Local/index.ts"
import insertDecisions from "../Local/insertDecisions.sql"
import insertOverrides from "../Local/insertOverrides.sql"
import * as ProjectLock from "../ProjectLock/index.ts"
import { ModelReferenceFromString } from "../Provider/index.ts"
import { Input } from "../schema/index.ts"
import * as Segment from "../Segmentation/Segment.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as DigestPair from "../util/DigestPair.ts"
import countRows from "./countRows.sql"
import listDecisions from "./listDecisions.sql"
import listOverrides from "./listOverrides.sql"
import * as TestUserDirectories from "./TestUserDirectories.ts"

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

export const layerFromDirectory = (directory: string) =>
  LocalDatabase.layerFromDirectory(directory, { backup: true }).pipe(Layer.provide(TestUserDirectories.layer))

export const layerWithMigrations = (directory: string, migrations: ReadonlyArray<Database.Migration>) =>
  layerFromDirectory(directory).pipe(Layer.provide(Layer.succeed(Database.Migrations, migrations)))

export const layerLockFromDirectory = (directory: string) =>
  ProjectLock.layer.pipe(Layer.provideMerge(layerFromDirectory(directory)))

/** A database of its own in a new temporary directory, kept for the scope. */
export const layerFromTemporaryDirectory = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped()).pipe(
  Effect.map(layerFromDirectory),
  Layer.unwrap
)

/** What a saved row is of: a segment of the file at a path, and a version of a trait's criteria. */
export interface Pins {
  readonly path: string
  readonly segment: string
  readonly criteria: string
}

/** A saved decision, with the model written as provider/model. */
export interface SavedDecision {
  readonly of: Pins
  readonly model: string
  readonly scores: typeof SegmentScores.Encoded
}

/** A saved pass. A reason makes it a dismissal, and its absence a baseline pass. */
export interface SavedOverride {
  readonly of: Pins
  readonly reason?: string
}

/** How many rows each table holds. */
export const counts = Database.run(countRows)

/** How many rows a table holds. */
export const count = (table: keyof Effect.Success<typeof counts>) => Effect.map(counts, (rows) => rows[table])

/** The digest of the text of the segment that is the whole of a file. */
export const segmentDigest = (path: string, content: string) =>
  pipe(
    { path, content },
    S.decodeEffect(Input),
    Effect.flatMap((input) => Segment.pin({ input })),
    Effect.map((pin): string => pin.digest)
  )

export const decisions = Database.run(listDecisions).pipe(
  Effect.flatMap(
    Effect.forEach(
      ({ path, segment, criteria, provider, model, ...row }) =>
        Effect.all(
          {
            model: pipe({ provider, model }, S.encodeUnknownEffect(ModelReferenceFromString)),
            scores: scoresFromProbabilities({
              conforming: row.conformingProbability,
              violating: row.violatingProbability,
              "not-applicable": row.notApplicableProbability
            })
          },
          { concurrency: "unbounded" }
        ).pipe(Effect.map((decision): SavedDecision => ({ of: { path, segment, criteria }, ...decision }))),
      { concurrency: 1 }
    )
  )
)

export const overrides = Database.run(listOverrides).pipe(
  Effect.map(Array.map(({ reason, ...of }): SavedOverride => ({ of, ...(reason !== null && { reason }) })))
)

/** Replaces every saved decision and pass. */
export const seed = Effect.fn("TestDatabase.seed")(function* (rows: {
  readonly decisions?: ReadonlyArray<SavedDecision>
  readonly overrides?: ReadonlyArray<SavedOverride>
}) {
  const db = yield* SqlClient.SqlClient
  yield* db`DELETE FROM models`
  yield* db`DELETE FROM segments`
  yield* db`DELETE FROM criteria`
  const saved = Array.map([...(rows.decisions ?? []), ...(rows.overrides ?? [])], (row) => row.of)
  if (!Array.isArrayNonEmpty(saved)) {
    return
  }
  yield* Database.run(saveSegments, { rows: Array.map(saved, ({ path, segment }) => ({ path, digest: segment })) })
  yield* Database.run(saveCriteria, { rows: Array.map(saved, ({ criteria }) => ({ digest: criteria })) })
  const models = new Map<string, number>()
  const decided = yield* Effect.forEach(
    rows.decisions ?? [],
    Effect.fnUntraced(function* ({ of, model, scores }) {
      let id = models.get(model)
      if (id === undefined) {
        const reference = yield* pipe(model, S.decodeUnknownEffect(ModelReferenceFromString))
        id = (yield* Database.run(saveModel, reference)).id
        models.set(model, id)
      }
      return {
        path: of.path,
        segment: of.segment,
        criteria: of.criteria,
        model: id,
        conformingProbability: scores.probabilities.conforming,
        violatingProbability: scores.probabilities.violating,
        notApplicableProbability: scores.probabilities["not-applicable"]
      }
    }),
    { concurrency: 1 }
  )
  if (Array.isArrayNonEmpty(decided)) {
    yield* Database.run(insertDecisions, { rows: decided })
  }
  const passed = Array.map(rows.overrides ?? [], ({ of, reason }) => ({
    path: of.path,
    segment: of.segment,
    criteria: of.criteria,
    reason: reason ?? null
  }))
  if (Array.isArrayNonEmpty(passed)) {
    yield* Database.run(insertOverrides, { rows: passed })
  }
}, Database.transaction)

/** Each saved decision's scores, with the reason of the dismissal saved for its segment and criteria, if any. */
export const assessed = Effect.all([decisions, overrides], { concurrency: 1 }).pipe(
  Effect.map(([decided, passed]) =>
    Array.map(decided, (decision) => {
      const dismissed = Array.findFirst(
        passed,
        (pass) =>
          pass.of.path === decision.of.path &&
          pass.of.segment === decision.of.segment &&
          pass.of.criteria === decision.of.criteria
      ).pipe(
        Option.flatMapNullishOr((pass) => pass.reason),
        Option.getOrUndefined
      )
      return { scores: decision.scores, ...(dismissed !== undefined && { dismissed }) }
    })
  )
)
