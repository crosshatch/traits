import { Effect, Schema as S, Struct } from "effect"

import { RetiredTrait, RetiredTraitFrontmatter } from "../Trait/RetiredTrait.ts"
import { Trait, TraitFrontmatter } from "../Trait/Trait.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

export type TraitFile = Frontmatter.ParseInput

/** Reads a file as strict frontmatter, then the body, when there is one, joined to it. */
const read = <Fields extends S.Struct.Fields & { readonly body: S.Top }>(schema: S.Struct<Fields>) => {
  const frontmatterSchema = schema.mapFields(Struct.omit(["body"]))
  const decode = S.decodeUnknownEffect(schema)
  return Effect.fnUntraced(function* (input: Frontmatter.ParseInput) {
    const { frontmatter, body } = yield* Frontmatter.parse(frontmatterSchema)(input)
    return yield* decode(body === "" ? frontmatter : { ...frontmatter, body })
  })
}

/** Reads a trait file: strict frontmatter, then the body, when there is one, joined to it. */
export const readTrait = read(Trait)

/** Reads a retired trait file the same way. */
export const readRetiredTrait = read(RetiredTrait)

/** Writes a trait file as `readTrait` reads it: the body after the frontmatter, and everything else in it. */
export const writeTrait = (frontmatter: TraitFrontmatter, body: string) =>
  Frontmatter.serialize(TraitFrontmatter)({ frontmatter, body })

/** Writes a retired trait file the same way. */
export const writeRetiredTrait = (frontmatter: RetiredTraitFrontmatter, body: string) =>
  Frontmatter.serialize(RetiredTraitFrontmatter)({ frontmatter, body })
