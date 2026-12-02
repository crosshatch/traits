import { Array, Schema as S, String } from "effect"

/** A module, package or one name imported from it that code of a trait's subject refers to, such as effect, @tanstack/react-query, sqlalchemy.orm, react::useEffect or a path relative to the workspace root such as src/db/client: a module also stands for the modules within it, and module::name for that name imported from it or from a module within it. */
export type TraitUse = typeof TraitUse.Type
export const TraitUse = S.String.check(S.isPattern(/^[^\s:]+(?:::[^\s:]+)?$/u), S.isMaxLength(500))
  .pipe(S.brand("traits/TraitUse"))
  .annotate({
    description:
      "A module, package or one name imported from it that code of a trait's subject refers to, such as effect, @tanstack/react-query, sqlalchemy.orm, react::useEffect or a path relative to the workspace root such as src/db/client: a module also stands for the modules within it, and module::name for that name imported from it or from a module within it."
  })

/** What code a trait applies to must refer to: one module or imported name, or a list of them of which any one is enough. */
export type TraitUses = typeof TraitUses.Type
export const TraitUses = S.Union([TraitUse, S.NonEmptyArray(TraitUse)]).annotate({
  description:
    "What code a trait applies to must refer to: one module or imported name, or a list of them of which any one is enough."
})

/** A module a segment refers to something imported from, with the names it refers to; no names when it is not known which. */
export interface UsedModule {
  readonly module: string
  readonly names: ReadonlySet<string>
}

/** Whether a module is the given one or within it, as effect/Schema is within effect and sqlalchemy.orm within sqlalchemy. */
const isWithin = (module: string, outer: string) =>
  module === outer || String.startsWith(`${outer}/`)(module) || String.startsWith(`${outer}.`)(module)

/** Whether a segment that refers to these modules uses any one of what the trait names. */
export const usesAny = (uses: TraitUses): ((used: ReadonlyArray<UsedModule>) => boolean) => {
  const wanted = Array.map(Array.ensure(uses), (use) => {
    const [module, name] = String.split(use, "::")
    return { module, name }
  })
  return (used) =>
    Array.some(wanted, (want) =>
      Array.some(
        used,
        (module) => isWithin(module.module, want.module) && (want.name === undefined || module.names.has(want.name))
      )
    )
}
