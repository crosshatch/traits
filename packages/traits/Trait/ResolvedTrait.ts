import { Effect, Schema as S } from "effect"

import { FilePin, pin } from "../Input/FilePin.ts"
import type { Input } from "../Input/Input.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import { Trait, TraitFrontmatter } from "./Trait.ts"

export type ResolvedTrait = typeof ResolvedTrait.Type
export const ResolvedTrait = S.Struct({ file: FilePin, trait: Trait })

const parse = Frontmatter.parse(TraitFrontmatter)

export const make = Effect.fn("ResolvedTrait.make")(function* (input: Input) {
  const { frontmatter, body } = yield* parse({ path: input.path, text: input.content })
  const file = yield* pin(input)
  return yield* ResolvedTrait.makeEffect({ file, trait: body === "" ? frontmatter : { ...frontmatter, body } })
})
