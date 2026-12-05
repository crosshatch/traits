import { Array, Context, Effect, Layer, Option } from "effect"
import type { ChildProcessSpawner } from "effect/process"

import * as Git from "../Git/Git.ts"
import type { Repository } from "../Repository.ts"
import type { TraitName } from "../Trait/TraitName.ts"
import { readRetiredTrait, readTrait } from "./readTrait.ts"
import * as TraitPath from "./TraitPath.ts"

export interface TraitHistoryOptions {
  /** The directory the traits are kept in, relative to the repository root. */
  readonly directory: string
  /** The commit the traits will be merged into. */
  readonly base: string
}

const make = Effect.fnUntraced(function* ({ directory, base }: TraitHistoryOptions) {
  const context = yield* Effect.context<Repository | ChildProcessSpawner.ChildProcessSpawner>()

  /** Every trait, active or retired, that has existed in the history of the base, by name. */
  const names = Effect.gen(function* () {
    const added = yield* Git.addedPaths(base, [`${directory}/`])
    return new Set(Array.getSomes(Array.map(added, (path) => TraitPath.parse(directory, path))).map(({ name }) => name))
  }).pipe(Effect.provideContext(context))

  const lineages = new Map<TraitName, Option.Option<ReadonlyArray<TraitName>>>()

  const findLineage = Effect.fnUntraced(function* (name: TraitName) {
    const activePath = TraitPath.active(directory, name)
    const retiredPath = TraitPath.retired(directory, name)
    const last = yield* Git.lastAdded("HEAD", [activePath, retiredPath])
    const added = Option.flatMap(last, ({ commit, paths }) =>
      Option.map(
        Array.findFirst(paths, (path) => path === activePath || path === retiredPath),
        (path) => ({ commit, path })
      )
    )
    if (Option.isNone(added)) {
      return Option.none<ReadonlyArray<TraitName>>()
    }
    const { commit, path } = added.value
    const text = yield* Git.show(commit, path)
    const file = { text, path }
    const parsed = path === activePath ? readTrait(file) : readRetiredTrait(file)
    const trait = yield* Effect.option(parsed)
    return Option.some(
      Option.match(trait, {
        onNone: () => [],
        onSome: (trait) => trait.lineage?.from ?? []
      })
    )
  })

  /** What a trait descended from, as of the last commit reachable from HEAD that added it, active or retired; none when no commit did. */
  const lineageOf = Effect.fnUntraced(function* (name: TraitName) {
    const known = lineages.get(name)
    if (known !== undefined) {
      return known
    }
    const lineage = yield* findLineage(name)
    lineages.set(name, lineage)
    return lineage
  }, Effect.provideContext(context))

  /** The paths of the trait files in force that the working tree changed since the base, where they were in force too. */
  const revised = Effect.gen(function* () {
    const changed = yield* Git.changedPaths(base, [`${directory}/`])
    return Array.flatMap(changed, ({ status, path }) =>
      status === "M" && Option.exists(TraitPath.parse(directory, path), ({ state }) => state === "active") ? [path] : []
    )
  }).pipe(Effect.provideContext(context))

  /** The trait in force at a path as of the base; none when there was none, or it does not parse. */
  const activeAtBase = (path: string) =>
    Git.show(base, path).pipe(
      Effect.flatMap((text) => readTrait({ text, path })),
      Effect.option,
      Effect.provideContext(context)
    )

  return { names, lineageOf, revised, activeAtBase }
})

/** What Git remembers of the traits kept in a directory, relative to a base commit. */
export class TraitHistory extends Context.Service<TraitHistory, Effect.Success<ReturnType<typeof make>>>()(
  "traits/Integrity/TraitHistory"
) {}

export const layer = (options: TraitHistoryOptions) => make(options).pipe(Layer.effect(TraitHistory))
