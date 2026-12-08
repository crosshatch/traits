import { NodeFileSystem } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, Exit, Schema as S, String } from "effect"

import { TraitBody } from "../Trait/TraitBody.ts"
import { readTrait, traitFiles } from "./readTraits.ts"

const decodeBody = S.decodeUnknownEffect(TraitBody)

describe("the repository's own traits", () => {
  it.effect("each decode as the trait schema says, under the name of their file", () =>
    Effect.gen(function* () {
      const files = yield* traitFiles
      const read = yield* Effect.forEach(
        files,
        (file) =>
          readTrait(file).pipe(
            Effect.tap(({ body }) => (String.isEmpty(body) ? Effect.void : decodeBody(body))),
            Effect.map(({ frontmatter }) => `${frontmatter.name}.md` === file),
            Effect.exit,
            Effect.map((exit) => ({ file, valid: Exit.isSuccess(exit) && exit.value }))
          ),
        { concurrency: 1 }
      )

      expect(files.length).toBeGreaterThan(0)
      expect(Array.filter(read, ({ valid }) => !valid)).toStrictEqual([])
    }).pipe(Effect.provide(NodeFileSystem.layer))
  )
})
