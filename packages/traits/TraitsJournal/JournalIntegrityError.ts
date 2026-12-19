import { Schema as S } from "effect"

import * as Trait from "../Trait/index.ts"
import { Digest } from "../util/Digest.ts"

export type JournalIntegrityErrorReason = typeof JournalIntegrityErrorReason.Type
export const JournalIntegrityErrorReason = S.TaggedUnion({
  /** The last journal record lacks its terminating newline. */
  IncompleteEntry: {},
  /** A trait definition does not match the digest supplied with it. */
  TraitDigestMismatch: {
    /** Name declared by the trait being checked. */
    name: Trait.TraitName,
    /** Digest stored in the journal or supplied for append. */
    expected: Digest,
    /** Digest computed from the canonical trait definition. */
    actual: Digest
  },
  /** An evolution does not match its recorded identifier. */
  EvolutionDigestMismatch: {
    /** Digest recorded as the evolution's ID. */
    expected: Digest,
    /** Digest computed from the canonical evolution record. */
    actual: Digest
  },
  /** An evolution references a version that the journal cannot resolve. */
  MissingVersion: {
    /** Input or output pin whose name and digest match no recorded trait definition. */
    pin: Trait.TraitPin
  }
})

export class JournalIntegrityError extends S.TaggedError<JournalIntegrityError>()("JournalIntegrityError", {
  /** The integrity check that failed and the values involved. */
  reason: JournalIntegrityErrorReason
}) {
  override get message() {
    return JournalIntegrityErrorReason.match(this.reason, {
      IncompleteEntry: () => "The last traits.journal entry is missing its final newline.",
      TraitDigestMismatch: ({ name, expected, actual }) =>
        `Invalid digest for trait ${name}. Expected ${expected}, computed ${actual}.`,
      EvolutionDigestMismatch: ({ expected, actual }) =>
        `Invalid evolution digest. Expected ${expected}, computed ${actual}.`,
      MissingVersion: ({ pin }) => `Missing journal version for ${pin.name} (${pin.digest}).`
    })
  }
}
