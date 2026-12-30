import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import * as Input from "../Input/index.ts"
import { FilePin, type ResolvedFile } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import type { TraitReplacement } from "./Evolution.ts"
import { EvolutionError, EvolutionErrorReason } from "./EvolutionError.ts"
import type { EvolveInput } from "./evolve.ts"

/** A change with the traits it would write, each pinned at the path `evolve` would write it to. */
export interface PlacedChange {
  readonly expected: ReadonlyArray<FilePin.FilePin>
  readonly change: EvolveInput
  readonly proposed: ReadonlyArray<ResolvedFile.ResolvedFile<Trait.Trait>>
}

/**
 * Works out where a change would write its traits, reading only the trait files it replaces. A replacement goes in its
 * directory when it has one, else over the replaced trait of the same name, else beside the first replaced trait.
 */
export const fromEvolveInput = Effect.fn("PlacedChange.fromEvolveInput")(function* (change: EvolveInput) {
  const originals = yield* Effect.forEach(
    change.before ?? [],
    (path) =>
      Input.read(path).pipe(
        Effect.flatMap((source) =>
          Effect.all({ trait: Trait.resolve(source), version: FilePin.fromInput(source) }, { concurrency: "unbounded" })
        ),
        Effect.mapError((cause) =>
          EvolutionError.make({ reason: EvolutionErrorReason.cases.UnreadableTrait.make({ path, cause }) })
        )
      ),
    { concurrency: 1 }
  )
  const replaced = Array.map(originals, (original) => original.trait)
  const expected = Array.map(originals, (original) => original.version)
  const destination = ({ directory, trait }: TraitReplacement) => {
    if (directory !== undefined) {
      return Trait.TraitLocation.file({ directory, name: trait.name })
    }
    const [first] = replaced
    if (first === undefined) {
      return undefined
    }
    const namesakes = Array.filter(replaced, (original) => original.content.name === trait.name)
    return namesakes.length === 1 && namesakes[0] !== undefined
      ? namesakes[0].pin.path
      : Trait.TraitLocation.sibling({ of: first.pin.path, name: trait.name })
  }
  return yield* Effect.forEach(
    change.after ?? [],
    Effect.fnUntraced(function* (replacement) {
      const path = destination(replacement)
      if (path === undefined) {
        return yield* EvolutionError.make({
          reason: EvolutionErrorReason.cases.MissingDirectory.make({ name: replacement.trait.name })
        })
      }
      return yield* Trait.pin({ path, content: replacement.trait })
    }),
    { concurrency: 1 }
  ).pipe(Effect.map((proposed) => ({ change, proposed, expected }) satisfies PlacedChange))
})
