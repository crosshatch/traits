import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as S from "effect/Schema"

import * as Evolution from "../../Evolution/index.ts"
import { GitRoot } from "../../Git/index.ts"
import { Reason } from "../../schema/index.ts"
import * as Tension from "../../Tension/index.ts"
import * as Elicitation from "../Elicitation.ts"
import { EvolveParameters } from "../Evolve.ts"

const save =
  "Call evolve separately for each approved change, passing the complete adoption unchanged, including expected and dismissals when present. Then check once if available."

/** A change and the existing traits it is in tension with, before any alternative is drafted. */
type ChangeInTension = typeof ChangeInTension.Type
const ChangeInTension = S.Struct({ change: Evolution.EvolveInput, tensions: S.Array(Tension.Tension) })

/** How far proposed trait changes got: approved, awaiting reconciliation or review, dismissed, or failed. */
export type TraitAdoptionStatus = typeof TraitAdoptionStatus.Type
export const TraitAdoptionStatus = S.TaggedUnion({
  Approved: { adoptions: S.Array(EvolveParameters) },
  Reconcile: { changes: S.Array(ChangeInTension) },
  Review: {
    proposals: S.Array(S.Struct({ prompt: Elicitation.Prompt, adoptions: S.Record(S.String, EvolveParameters) }))
  },
  Dismissed: {},
  Failed: {}
})

/** The status of proposed trait changes with instructions for what to do next. */
export type TraitAdoptionOutcome = typeof TraitAdoptionOutcome.Type
export const TraitAdoptionOutcome = S.Struct({ status: TraitAdoptionStatus, instructions: S.String })

/** A placed change with the tensions it would leave. */
export interface AssessedChange {
  readonly placed: Evolution.PlacedChange.PlacedChange
  readonly tensions: ReadonlyArray<Tension.Tension>
}

/** One change to put to the user, with the alternatives drafted to settle its tensions when there are any. */
export interface Proposal {
  readonly original: AssessedChange
  readonly alternatives?: ReadonlyArray<AssessedChange> | undefined
}

const parts = (change: Evolution.EvolveInput) => ({
  before: Array.fromIterable(change.before ?? []),
  after: Array.fromIterable(change.after ?? [])
})

const statement = (change: Evolution.EvolveInput) => {
  const { before, after } = parts(change)
  const names = Array.join(
    Array.map(after, (entry) => `“${entry.trait.name}”`),
    " and "
  )
  const files = Array.join(before, " and ")
  if (Array.isReadonlyArrayEmpty(before)) {
    return `Adopt the ${after.length === 1 ? "trait" : "traits"} ${names}`
  }
  if (Array.isReadonlyArrayEmpty(after)) {
    return `Remove ${files}`
  }
  if (before.length > 1 && after.length === 1) {
    return `Merge ${files} into ${names}`
  }
  if (before.length === 1 && after.length > 1) {
    return `Split ${files} into ${names}`
  }
  return `Replace ${files} with ${names}`
}

const describe = Effect.fn("TraitAdoption.describe")(function* ({ placed, tensions }: AssessedChange, title: string) {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { before, after } = parts(placed.change)
  const written = new Set(Array.map(placed.proposed, (trait) => trait.pin.path))
  return yield* Effect.forEach(
    Array.zip(after, placed.proposed),
    Effect.fnUntraced(function* ([{ directory, trait }, { pin }]) {
      const found =
        directory === undefined ||
        (yield* fs.exists(path.join(root, directory)).pipe(Effect.orElseSucceed(() => false)))
      return [
        after.length > 1 ? `“${trait.name}”` : undefined,
        trait.subject === undefined ? undefined : `Applies to: ${trait.subject}`,
        trait.assertion === undefined ? `Guidance only: ${trait.purpose}` : `Assertion: ${trait.assertion}`,
        trait.prelude === undefined ? undefined : "Runs an agent before each check.",
        directory === undefined ? `Save as: ${pin.path}` : `Save in: ${directory}/${found ? "" : " (create)"}`
      ]
    }),
    { concurrency: 1 }
  ).pipe(
    Effect.map((traits) =>
      Array.join(
        Array.filter(
          [
            title,
            ...Array.flatten(traits),
            Array.isReadonlyArrayNonEmpty(before) ? `Reason: ${placed.change.reason}` : undefined,
            ...Array.map(
              tensions,
              ({ first, second, relation, probability }) =>
                `In tension with ${written.has(first) ? second : first}: ${relation} (${probability.toFixed(2)}).`
            )
          ],
          Predicate.isNotUndefined
        ),
        "\n\n"
      )
    )
  )
})

const proposalKey = (index: number) => `proposal${index + 1}`

const proposalTitle = (placedChange: Evolution.PlacedChange.PlacedChange) => {
  const { change } = placedChange
  if (!("after" in change)) {
    return Array.headNonEmpty(change.before)
  }
  const first = Array.headNonEmpty(change.after)
  if (first.directory === undefined) {
    return placedChange.proposed[0]?.pin.path ?? first.trait.name
  }
  return `${first.directory}/${first.trait.name}`
}

const adopt = "Adopt"
const keepBoth = "Keep both"
const asProposed = "As proposed"
const skip = {
  label: "Skip",
  next: "Do not call evolve for this proposal or ask about it again. If the user asks for a tension to be settled another way, propose a change that replaces the traits it names."
}

const settling = {
  duplicate: "For a duplicate, keep one of the traits by replacing the other with it, or merge them into one.",
  contradiction:
    "For a contradiction, keep the trait the conversation supports and replace the other, or narrow the subject or paths of one so the two no longer meet.",
  overlap:
    "For an overlap, extract the shared practice into a trait of its own and rewrite both without it, or narrow one so each practice is stated once."
} satisfies Record<Tension.TensionRelation, string>

const reconcile = (changes: ReadonlyArray<ChangeInTension>) => {
  const relations = new Set(
    Array.flatMap(changes, (change) => Array.map(change.tensions, (tension) => tension.relation))
  )
  return TraitAdoptionOutcome.make({
    status: TraitAdoptionStatus.cases.Reconcile.make({ changes }),
    instructions: Array.join(
      [
        "These changes are in tension with existing traits. Do not ask the user yet.",
        "For each change, read the traits it is in tension with and draft one to three alternative changes from the conversation that settle the tension in different ways. Each alternative is a complete change: list every trait file it replaces in before and give their complete replacements in after.",
        ...Array.flatMap(Record.toEntries(settling), ([relation, text]) => (relations.has(relation) ? [text] : [])),
        "Keep every requirement, exception and example the conversation does not overturn.",
        "Then call proposeTraits again with every change, giving each of these changes as { change, alternatives } with change exactly as listed here. The user will choose an alternative, keep both traits as first proposed, or skip."
      ],
      " "
    )
  })
}

interface Choice {
  readonly label: string
  readonly adoption: EvolveParameters
}

const adoption = ({ change, expected }: Evolution.PlacedChange.PlacedChange): EvolveParameters => ({
  evolution: change,
  ...(Array.isReadonlyArrayNonEmpty(expected) && { expected })
})

const choices = ({ original, alternatives = [] }: Proposal): ReadonlyArray<Choice> => {
  if (Array.isReadonlyArrayEmpty(alternatives)) {
    return [{ label: adopt, adoption: adoption(original.placed) }]
  }
  const dismissals = Array.map(original.tensions, ({ first, second }) => ({
    first,
    second,
    reason: Reason.make("The user chose to keep both when adopting the change.")
  }))
  return [
    ...Array.map(alternatives, (alternative, index) => ({
      label: `Option ${index + 1}`,
      adoption: adoption(alternative.placed)
    })),
    Array.isReadonlyArrayNonEmpty(original.tensions)
      ? { label: keepBoth, adoption: { ...adoption(original.placed), dismissals } }
      : { label: asProposed, adoption: adoption(original.placed) }
  ]
}

const question = Effect.fnUntraced(function* ({ original, alternatives = [] }: Proposal) {
  if (Array.isReadonlyArrayEmpty(alternatives)) {
    return yield* describe(original, `${statement(original.placed.change)}?`)
  }
  const proposed = yield* describe(original, `Proposed: ${statement(original.placed.change)}`)
  return yield* Effect.forEach(
    alternatives,
    (alternative, index) => describe(alternative, `Option ${index + 1}: ${statement(alternative.placed.change)}`),
    { concurrency: 1 }
  ).pipe(
    Effect.map((options) =>
      Array.join(
        [
          "How should this change settle its tension with existing traits?",
          proposed,
          ...options,
          Array.isReadonlyArrayNonEmpty(original.tensions)
            ? "Keep both adopts the change as first proposed and records that its traits can stand together, so the tension is no longer reported."
            : "As proposed adopts the change as first proposed."
        ],
        "\n\n"
      )
    )
  )
})

/**
 * Asks the user about each change. A change in tension with existing traits is not put to the user until alternatives
 * that settle the tension have been drafted for it: the outcome then lists those changes instead. A change given with
 * alternatives offers each of them, keeping both traits as first proposed, or skipping.
 */
export const propose = Effect.fn("TraitAdoption.propose")(function* (proposals: ReadonlyArray<Proposal>) {
  const inTension = Array.flatMap(proposals, ({ original, alternatives = [] }) =>
    Array.isReadonlyArrayEmpty(alternatives) && Array.isReadonlyArrayNonEmpty(original.tensions)
      ? [{ change: original.placed.change, tensions: original.tensions }]
      : []
  )
  if (Array.isArrayNonEmpty(inTension)) {
    return reconcile(inTension)
  }
  const asked = yield* Effect.forEach(
    proposals,
    Effect.fnUntraced(function* (proposal) {
      return { proposal, question: yield* question(proposal), choices: choices(proposal) }
    }),
    { concurrency: 1 }
  )
  const result = yield* Elicitation.make({
    message: Array.join(
      Array.map(asked, (proposal) => proposal.question),
      "\n\n---\n\n"
    ),
    schema: S.Struct(
      Record.fromEntries(
        Array.map(asked, (entry, index) => {
          const { original, alternatives = [] } = entry.proposal
          const title = proposalTitle(original.placed)
          return [
            proposalKey(index),
            Array.isReadonlyArrayNonEmpty(alternatives)
              ? S.Literals([skip.label, ...Array.map(entry.choices, (choice) => choice.label)]).annotate({
                  title,
                  default: skip.label
                })
              : S.Boolean.annotate({ title: `Adopt ${title}`, default: false })
          ] as const
        })
      )
    ),
    instructions: `Ask about every proposal, each as its own question, together in one dialog when your UI accepts several questions. Offer exactly each proposal's listed options by label, and follow the chosen option's next. Once all are answered, ${save}`
  }).pipe(Effect.catchTags({ ElicitationDeclined: () => Effect.undefined }))
  if (result === undefined) {
    return TraitAdoptionOutcome.make({
      status: TraitAdoptionStatus.cases.Failed.make({}),
      instructions: "Report that the approval form failed. Do not call evolve."
    })
  }
  if (result.action === "agent") {
    return TraitAdoptionOutcome.make({
      status: TraitAdoptionStatus.cases.Review.make({
        proposals: Array.map(asked, ({ question, choices }) => ({
          prompt: {
            question,
            options: [
              ...Array.map(choices, (choice) => ({
                label: choice.label,
                next: `Call evolve with this proposal's adoption for “${choice.label}”, unchanged, as its arguments.`
              })),
              skip
            ]
          },
          adoptions: Record.fromIterableWith(choices, (choice) => [choice.label, choice.adoption])
        }))
      }),
      instructions: result.instructions
    })
  }
  const adoptions =
    result.action === "accept"
      ? Array.flatMap(asked, (proposal, index) => {
          const answer = result.content[proposalKey(index)]
          const label = answer === true ? adopt : answer
          return Array.flatMap(proposal.choices, (choice) => (choice.label === label ? [choice.adoption] : []))
        })
      : []
  if (!Array.isArrayNonEmpty(adoptions)) {
    return TraitAdoptionOutcome.make({
      status: TraitAdoptionStatus.cases.Dismissed.make({}),
      instructions: "Stop. Do not ask again or call evolve."
    })
  }
  return TraitAdoptionOutcome.make({
    status: TraitAdoptionStatus.cases.Approved.make({ adoptions }),
    instructions: `The user approved only these changes. ${save} Do not ask again about any other proposed change.`
  })
})
