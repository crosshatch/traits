import { Schema as S } from "effect"

import { digests } from "../../Evolution/CommonFields.ts"
import { FilePin, WorkspacePath } from "../../schema/index.ts"

/** How the journal failed verification. */
export type JournalIntegrityErrorReason = typeof JournalIntegrityErrorReason.Type
export const JournalIntegrityErrorReason = S.TaggedUnion({
  /** The last journal record lacks its terminating newline. */
  IncompleteEntry: {},
  /** A trait definition does not match the digest supplied with it. */
  TraitDigestMismatch: { path: WorkspacePath, digests },
  /** An evolution does not match its recorded identifier. */
  EvolutionDigestMismatch: { digests },
  /** An evolution references a version that the journal cannot resolve. */
  MissingVersion: {
    /** Input or output pin whose path and digest match no recorded trait definition. */
    pin: FilePin.FilePin
  }
})

export class JournalIntegrityError extends S.TaggedError<JournalIntegrityError, { readonly brand: unique symbol }>()(
  "JournalIntegrityError",
  {
    /** The integrity check that failed and the values involved. */
    reason: JournalIntegrityErrorReason
  }
) {
  override get message() {
    return JournalIntegrityErrorReason.match(this.reason, {
      IncompleteEntry: () => "The last traits.journal entry is missing its final blank line.",
      TraitDigestMismatch: (traitDigestMismatch) =>
        `Invalid digest for trait ${traitDigestMismatch.path}. Expected ${traitDigestMismatch.digests.expected}, computed ${traitDigestMismatch.digests.actual}.`,
      EvolutionDigestMismatch: (evolutionDigestMismatch) =>
        `Invalid evolution digest. Expected ${evolutionDigestMismatch.digests.expected}, computed ${evolutionDigestMismatch.digests.actual}.`,
      MissingVersion: ({ pin }) => `Missing journal version for ${pin.path} (${pin.digest}).`
    })
  }
}
