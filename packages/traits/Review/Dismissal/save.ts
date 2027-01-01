import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"

import * as Assessment from "../../Assessment/index.ts"
import * as Database from "../../Database/index.ts"
import type { ModelReference } from "../../Provider/index.ts"
import type { Threshold } from "../../schema/index.ts"
import type { DismissalProposal } from "./DismissalProposal.ts"
import dismissSegment from "./dismissSegment.sql"
import findSegment from "./findSegment.sql"

/** Apply proposals in order so only the first dismissal of each segment succeeds. */
export const save = Effect.fn("Review.saveDismissals")(
  (params: {
    readonly model: ModelReference
    readonly threshold: Threshold.Threshold
    readonly proposals: ReadonlyArray<DismissalProposal>
  }) =>
    Effect.forEach(
      params.proposals,
      Effect.fnUntraced(function* (proposal) {
        const {
          file,
          trait,
          value: { location, reason }
        } = proposal.dismissal
        const row = yield* Database.run(findSegment, {
          path: file.path,
          fileDigest: file.digest,
          criteriaDigest: trait.digest,
          ...params.model,
          startLine: location?.start.line ?? null,
          startColumn: location?.start.column ?? null,
          endLine: location?.end.line ?? null,
          endColumn: location?.end.column ?? null
        })
        if (row === null) {
          return []
        }
        const segment = Assessment.SegmentRow.toAssessment(row)
        if (segment === undefined || !pipe(segment, Assessment.isSuspicious(params.threshold))) {
          return []
        }
        yield* Database.run(dismissSegment, { id: row.id, reason })
        return [proposal]
      }),
      { concurrency: 1 }
    ).pipe(Effect.map(Array.flatten)),
  Database.transaction
)
