import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"
import { hasRelation, Tension } from "../Tension/Tension.ts"
import * as Format from "../util/Format.ts"
import { Candidate } from "./Candidate.ts"

/** What checking against a candidate finds: the files it flags, and how many checks could not be finished. */
export type CandidatePreview = typeof CandidatePreview.Type
export const CandidatePreview = S.Struct({
  flagged: S.Array(
    S.Struct({
      path: WorkspacePath.annotateKey({ description: "The workspace-relative path of a file the candidate flags." }),
      suspicions: S.Int.check(S.isGreaterThan(0)).annotateKey({
        description: "How many suspicions the candidate raises in the file."
      })
    })
  ).annotateKey({ description: "The files the candidate would flag once enabled." }),
  incomplete: S.Natural.annotateKey({
    description: "How many checks against the candidate could not be finished, which flagged then leaves out."
  })
}).annotate({
  description: "What checking against a candidate finds: the files it flags, and how many checks could not be finished."
})

/** A candidate with how it fits the project: its tensions with the traits already checked against, and what checking against it finds. */
export type CandidateAnalysis = typeof CandidateAnalysis.Type
export const CandidateAnalysis = S.Struct({
  candidate: Candidate,
  tensions: S.Array(Tension).annotateKey({
    description:
      "The candidate's tensions with the traits already checked against: those it duplicates, contradicts or overlaps. The candidate is second in each pair."
  }),
  preview: CandidatePreview.annotateKey({
    description:
      "What checking against the candidate finds. Absent when it was not checked against before a ruling: it duplicates a trait already checked against, or it has a prelude, which has an agent act on the definition and so waits until the trait is enabled."
  }).pipe(S.optionalKey)
}).annotate({
  description:
    "A candidate with how it fits the project: its tensions with the traits already checked against, and what checking against it finds."
})

/** The ruling to recommend: disable a duplicate, enable what is in no contradiction, and suggest nothing for a contradiction, which only the user can settle. */
export const recommend = ({ tensions }: CandidateAnalysis) => {
  if (pipe(tensions, hasRelation("duplicate"))) {
    return "disable" as const
  }
  return pipe(tensions, hasRelation("contradiction")) ? undefined : ("enable" as const)
}

/** A candidate as a reviewer reads it before giving a ruling: where it comes from, what it requires, its prelude in full, its tensions and what it flags. */
export const describe = ({ candidate, tensions, preview }: CandidateAnalysis) => {
  const { path, trait, previous } = candidate
  const filters = [
    ...(trait.path === undefined ? [] : [`paths ${Array.join(Array.ensure(trait.path), ", ")}`]),
    ...(trait.content === undefined ? [] : [`content ${Array.join(Array.ensure(trait.content), ", ")}`])
  ]
  const flags = () => {
    if (preview === undefined) {
      return [
        trait.prelude === undefined
          ? "Flags: not checked, since it duplicates a trait already checked against"
          : "Flags: not checked until enabled, since its prelude has an agent act on it"
      ]
    }
    const total = Array.reduce(preview.flagged, 0, (sum, flagged) => sum + flagged.suspicions)
    return [
      `Flags: ${Format.pluralize(total, "suspicion")} in ${Format.pluralize(preview.flagged.length, "file")}`,
      ...Array.map(preview.flagged, (flagged) => `  ${flagged.path} (${flagged.suspicions})`)
    ]
  }
  return Array.join(
    [
      `${path} (${previous === undefined ? "new" : `changed since it was ${previous}`})`,
      `Applies to: ${Array.isArrayNonEmpty(filters) ? Array.join(filters, "; ") : "every file"}`,
      ...(trait.subject === undefined ? [] : [`Subject: ${trait.subject}`]),
      ...(trait.assertion === undefined ? [] : [`Assertion: ${trait.assertion}`]),
      `Purpose: ${trait.purpose}`,
      ...(trait.prelude === undefined
        ? []
        : [`Prelude, which a read-only agent follows before each check: ${trait.prelude}`]),
      ...Array.map(
        tensions,
        (tension) => `Tension: ${tension.relation} (${tension.probability.toFixed(2)}) with ${tension.first}`
      ),
      ...flags()
    ],
    "\n"
  )
}
