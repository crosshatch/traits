import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"

import { AssessmentStore } from "../../Assessment/index.ts"
import * as Input from "../../Input/index.ts"
import type { ModelReference } from "../../Provider/index.ts"
import { FilePin, PositionRange, type Threshold } from "../../schema/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import { Segmenter } from "../../Segmentation/Segmenter.ts"
import type { DismissalProposal } from "./DismissalProposal.ts"

/** The segments of the version of a file a finding was made of, by location. None when the file on disk is another version or cannot be read. */
const locate = Effect.fnUntraced(
  function* (file: FilePin.FilePin) {
    const segmenter = yield* Segmenter
    const byLocation = new Map<string | undefined, FilePin.FilePin>()
    const input = yield* Input.read(file.path)
    const current = yield* FilePin.fromInput(input)
    if (current.digest !== file.digest) {
      return byLocation
    }
    yield* segmenter.segment(input).pipe(
      Stream.runForEach(
        Effect.fnUntraced(function* (segment) {
          const pin = yield* Segment.pin(segment)
          byLocation.getOrInsert(PositionRange.key(Segment.location(segment)), pin)
        })
      )
    )
    return byLocation
  },
  Effect.catchTags({
    InputResolutionError: () => Effect.succeed(new Map<string | undefined, FilePin.FilePin>()),
    SegmentationError: () => Effect.succeed(new Map<string | undefined, FilePin.FilePin>())
  })
)

/** Apply proposals in order so only the first dismissal of each segment succeeds. */
export const save = Effect.fn("Review.saveDismissals")(function* (params: {
  readonly model: ModelReference
  readonly threshold: Threshold.Threshold
  readonly proposals: ReadonlyArray<DismissalProposal>
}) {
  const files = new Map<string, ReadonlyMap<string | undefined, FilePin.FilePin>>()
  return yield* Effect.forEach(
    params.proposals,
    Effect.fnUntraced(function* (proposal) {
      const {
        file,
        trait,
        value: { location, reason }
      } = proposal.dismissal
      const version = `${file.digest}:${file.path}`
      let segments = files.get(version)
      if (segments === undefined) {
        segments = yield* locate(file)
        files.set(version, segments)
      }
      const segment = segments.get(PositionRange.key(location))
      if (segment === undefined) {
        return []
      }
      return yield* AssessmentStore.dismiss({
        model: params.model,
        threshold: params.threshold,
        segment,
        criteria: trait.digest,
        reason
      }).pipe(Effect.map((saved) => (saved ? [proposal] : [])))
    }),
    { concurrency: 1 }
  ).pipe(Effect.map(Array.flatten))
})
