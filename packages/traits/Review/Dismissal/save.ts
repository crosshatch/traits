import { eq } from "drizzle-orm"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"

import * as Assessment from "../../Assessment/index.ts"
import * as Database from "../../Database/index.ts"
import type { ModelReference } from "../../Provider/index.ts"
import type { Threshold } from "../../schema/index.ts"
import { SegmentRow, T } from "../../Tables/index.ts"
import type { DismissalProposal } from "./DismissalProposal.ts"

/** Apply proposals in order so only the first dismissal of each segment succeeds. */
export const save = Effect.fn("Review.saveDismissals")(function* (params: {
  readonly model: ModelReference
  readonly threshold: Threshold.Threshold
  readonly proposals: ReadonlyArray<DismissalProposal>
}) {
  const db = yield* Database.Database
  const accepted: Array<DismissalProposal> = []
  for (const proposal of params.proposals) {
    const {
      file,
      trait,
      value: { location, reason }
    } = proposal.dismissal
    const saved = yield* db.query.assessments.findFirst({
      where: {
        path: file.path,
        complete: true,
        fileDigest: file.digest,
        criteriaDigest: trait.digest,
        by: params.model
      },
      columns: {},
      with: {
        segments: {
          where: {
            startLine: location?.start.line ?? { isNull: true },
            startColumn: location?.start.column ?? { isNull: true },
            endLine: location?.end.line ?? { isNull: true },
            endColumn: location?.end.column ?? { isNull: true }
          },
          limit: 1
        }
      }
    })
    const row = saved?.segments[0]
    if (row === undefined) {
      continue
    }
    const segment = SegmentRow.toAssessment(row)
    if (segment === undefined || !pipe(segment, Assessment.isSuspicious(params.threshold))) {
      continue
    }
    yield* db.update(T.segments).set({ dismissed: reason }).where(eq(T.segments.id, row.id))
    accepted.push(proposal)
  }
  return accepted
}, Database.transaction)
