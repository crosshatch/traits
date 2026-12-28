import { Array, Effect, Schema as S } from "effect"

import * as Input from "../Input/index.ts"
import * as Trait from "../Trait/index.ts"
import type { TraitReplacement } from "./Evolution.ts"
import { EvolutionError, EvolutionErrorReason } from "./EvolutionError.ts"
import { EvolveInput } from "./evolve.ts"

/** A change found in tension with existing traits, with the changes drafted to settle that tension. */
export type Reconciliation = typeof Reconciliation.Type
export const Reconciliation = S.Struct({
  change: EvolveInput.annotateKey({ description: "The change exactly as proposeTraits reported it in tension." }),
  alternatives: S.Array(EvolveInput)
    .check(S.isBetweenLength(1, 3))
    .annotateKey({ description: "One to three complete changes that each settle the tension another way." })
}).annotate({ description: "A change in tension with existing traits and the alternatives that would settle it." })

/** One change put to the user, alone or with the alternatives that would settle its tensions. */
export type TraitProposal = typeof TraitProposal.Type
export const TraitProposal = S.Union([Reconciliation, EvolveInput])

/** The changes to traits put to the user together, each one adopted or skipped on its own. */
export type TraitChanges = typeof TraitChanges.Type
export const TraitChanges = S.Array(TraitProposal)
  .annotate({ description: "One to four changes to traits." })
  .check(S.isBetweenLength(1, 4))

/**
 * Where `evolve` writes a replacement: in its directory when it has one, else over the replaced trait of the same name,
 * else beside the first replaced trait. Undefined when it has no directory and nothing is replaced.
 */
export const destination = (
  { directory, trait: { name } }: TraitReplacement,
  replaced: ReadonlyArray<Input.ResolvedFile<Trait.Trait>>
) => {
  if (directory !== undefined) {
    return Trait.TraitLocation.file({ directory, name })
  }
  const [first] = replaced
  if (first === undefined) {
    return undefined
  }
  const namesakes = Array.filter(replaced, ({ content }) => content.name === name)
  return namesakes.length === 1 && namesakes[0] !== undefined
    ? namesakes[0].pin.path
    : Trait.TraitLocation.sibling({ of: first.pin.path, name })
}

/** A change with the traits it would write, each pinned at the path `evolve` would write it to. */
export interface PlacedChange {
  readonly expected: ReadonlyArray<Input.FilePin>
  readonly change: EvolveInput
  readonly proposed: ReadonlyArray<Input.ResolvedFile<Trait.Trait>>
}

/** Works out where a change would write its traits, reading only the trait files it replaces. */
export const place = Effect.fn("Evolution.place")(function* (change: EvolveInput) {
  const originals = yield* Effect.forEach(
    change.before ?? [],
    (path) =>
      Input.read(path).pipe(
        Effect.flatMap((source) =>
          Effect.all({ trait: Trait.resolve(source), version: Input.pin(source) }, { concurrency: "unbounded" })
        ),
        Effect.mapError((cause) =>
          EvolutionError.make({ reason: EvolutionErrorReason.cases.UnreadableTrait.make({ path, cause }) })
        )
      ),
    { concurrency: 1 }
  )
  const replaced = Array.map(originals, ({ trait }) => trait)
  const expected = Array.map(originals, ({ version }) => version)
  const proposed = yield* Effect.forEach(
    change.after ?? [],
    Effect.fnUntraced(function* (replacement) {
      const path = destination(replacement, replaced)
      if (path === undefined) {
        return yield* EvolutionError.make({
          reason: EvolutionErrorReason.cases.MissingDirectory.make({ name: replacement.trait.name })
        })
      }
      return yield* Trait.pin({ path, content: replacement.trait })
    }),
    { concurrency: 1 }
  )
  return { change, proposed, expected } satisfies PlacedChange
})
