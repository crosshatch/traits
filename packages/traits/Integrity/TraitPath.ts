import { Option, pipe, Schema as S, String } from "effect"

import { TraitName } from "../Trait/TraitName.ts"

/** The directory, within the traits directory, that retired traits are kept in. */
export const retiredDirectory = "retired"

/** Where retired traits are kept, given the traits directory. */
export const retiredWithin = (directory: string) => `${directory}/${retiredDirectory}`

/** The path of the trait in force with a name. */
export const active = (directory: string, name: string) => `${directory}/${name}.md`

/** The path of the retired trait with a name. */
export const retired = (directory: string, name: string) => `${retiredWithin(directory)}/${name}.md`

export interface TraitPath {
  readonly name: TraitName
  readonly state: "active" | "retired"
}

/** The trait name a file name is for, when it is one: a kebab-case name followed by .md. */
const nameOf = (file: string): Option.Option<TraitName> =>
  pipe(file, String.endsWith(".md")) ? pipe(file, String.slice(0, -3), S.decodeOption(TraitName)) : Option.none()

/** The trait a path in the repository is for, and whether it is in force or retired, when it is for one. */
export const parse = (directory: string, path: string): Option.Option<TraitPath> => {
  if (!pipe(path, String.startsWith(`${directory}/`))) {
    return Option.none()
  }
  const inside = pipe(path, String.slice(directory.length + 1))
  const isRetired = pipe(inside, String.startsWith(`${retiredDirectory}/`))
  const file = isRetired ? pipe(inside, String.slice(retiredDirectory.length + 1)) : inside
  if (pipe(file, String.includes("/"))) {
    return Option.none()
  }
  return Option.map(nameOf(file), (name) => ({ name, state: isRetired ? "retired" : "active" }))
}
