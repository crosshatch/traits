import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema as S } from "effect"

import { readRetired, readTrait } from "../Trait/checkTraits.ts"
import { RetiredTrait } from "../Trait/RetiredTrait.ts"
import { Trait } from "../Trait/Trait.ts"
import * as Frontmatter from "../util/Frontmatter.ts"

const decodeRetired = S.decodeEffect(RetiredTrait)
const encodeRetired = S.encodeEffect(RetiredTrait)
const encodeTrait = S.encodeEffect(Trait)

const path = "traits/a-trait.md"

describe("traits", () => {
  it.effect("read the frontmatter as the trait and what follows it as the body, and write both back", () =>
    Effect.gen(function* () {
      const text = "---\nname: a-trait\nsubject: Notes.\npurpose: Why.\n---\nAn example.\n\n---\n\nAfter a rule."
      const trait = yield* readTrait({ text, path })
      expect(trait).toStrictEqual({
        name: "a-trait",
        subject: "Notes.",
        purpose: "Why.",
        body: "An example.\n\n---\n\nAfter a rule."
      })
      const { body, ...frontmatter } = yield* encodeTrait(trait)
      expect(Frontmatter.serialize({ frontmatter, body: body ?? "" })).toBe(text)
    })
  )

  it.effect("leave out a body that is only whitespace", () =>
    Effect.gen(function* () {
      const trait = yield* readTrait({
        text: "---\r\nname: a-trait\r\npurpose: Why.\r\n---\r\n\r\n  \r\n",
        path
      })
      expect(trait).toStrictEqual({ name: "a-trait", purpose: "Why." })
    })
  )

  it.effect.each([
    ["has no frontmatter", "name: a-trait\npurpose: Why.\n", "MissingFrontmatterError"],
    ["has a key that a trait does not", "---\nname: a-trait\npurpose: Why.\nscope: file\n---\n", "SchemaError"],
    ["puts its body in the frontmatter", "---\nname: a-trait\npurpose: Why.\nbody: An example.\n---\n", "SchemaError"]
  ] as const)("report a file that %s", ([, text, tag]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(readTrait({ text, path }))
      expect(error._tag).toBe(tag)
    })
  )
})

describe("retired traits", () => {
  it.effect("are written with why they were retired, read back as they were, and refused as traits in force", () =>
    Effect.gen(function* () {
      const retired = yield* decodeRetired({
        name: "legacy",
        purpose: "Keeps legacy in check.",
        retired: "The runner checks this itself now."
      })
      const text = Frontmatter.serialize({ frontmatter: yield* encodeRetired(retired), body: "" })
      expect(text).toBe(
        "---\nname: legacy\npurpose: Keeps legacy in check.\nretired: The runner checks this itself now.\n---\n"
      )
      const parsed = yield* readRetired({ text, path: "traits/retired/legacy.md" })
      expect(parsed).toStrictEqual(retired)
      const asInForce = yield* Effect.flip(readTrait({ text, path: "traits/legacy.md" }))
      expect(asInForce._tag).toBe("SchemaError")
    })
  )
})
