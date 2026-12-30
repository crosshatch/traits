import { assert, describe, it } from "@effect/vitest"
import * as S from "effect/Schema"
import { expectTypeOf } from "vite-plus/test"

import { atLeastOne } from "../schema/index.ts"

describe(atLeastOne, () => {
  it("requires one of two fields and leaves the other optional", () => {
    const schema = atLeastOne({ first: S.String, second: S.Finite })
    type Expected =
      | { readonly first: string; readonly second?: number }
      | { readonly first?: string; readonly second: number }

    expectTypeOf<typeof schema.Type>().toEqualTypeOf<Expected>()
    expectTypeOf<typeof schema.Encoded>().toEqualTypeOf<{ readonly first?: string; readonly second?: number }>()
    expectTypeOf<{ readonly first: string }>().toExtend<typeof schema.Type>()
    expectTypeOf<{ readonly second: number }>().toExtend<typeof schema.Type>()
    expectTypeOf<{ readonly first: string; readonly second: number }>().toExtend<typeof schema.Type>()
    expectTypeOf<{}>().not.toExtend<typeof schema.Type>()

    const valid = S.is(schema)
    assert.isTrue(valid({ first: "a" }))
    assert.isTrue(valid({ second: 1 }))
    assert.isTrue(valid({ first: "a", second: 1 }))
    assert.isFalse(valid({}))
  })

  it("types one member per field for three fields", () => {
    const schema = atLeastOne({ first: S.String, second: S.Finite, third: S.Boolean })

    expectTypeOf<typeof schema.Type>().toEqualTypeOf<
      | { readonly first: string; readonly second?: number; readonly third?: boolean }
      | { readonly first?: string; readonly second: number; readonly third?: boolean }
      | { readonly first?: string; readonly second?: number; readonly third: boolean }
    >()
    expectTypeOf<{}>().not.toExtend<typeof schema.Type>()

    const valid = S.is(schema)
    assert.isTrue(valid({ third: true }))
    assert.isFalse(valid({}))
  })

  it("requires the fields every member shares", () => {
    const schema = atLeastOne({ first: S.String, second: S.Finite }, { id: S.String })

    expectTypeOf<typeof schema.Type>().toEqualTypeOf<
      | { readonly id: string; readonly first: string; readonly second?: number }
      | { readonly id: string; readonly first?: string; readonly second: number }
    >()
    expectTypeOf<{ readonly first: string }>().not.toExtend<typeof schema.Type>()
    expectTypeOf<{ readonly id: string }>().not.toExtend<typeof schema.Type>()

    const valid = S.is(schema)
    assert.isTrue(valid({ id: "a", second: 1 }))
    assert.isFalse(valid({ first: "a" }))
    assert.isFalse(valid({ id: "a" }))
  })

  it("lists each field once in its JSON Schema", () => {
    assert.deepEqual<unknown>(
      S.toJsonSchemaDocument(atLeastOne({ first: S.String, second: S.Finite }, { id: S.String })).definitions,
      {
        AtLeastOne: {
          type: "object",
          properties: { id: { type: "string" }, first: { type: "string" }, second: { type: "number" } },
          required: ["id"],
          additionalProperties: true,
          allOf: [
            {
              anyOf: [{ required: ["first"] }, { required: ["second"] }],
              title: "At least one field",
              description: "At least one of first, second is present."
            }
          ]
        }
      }
    )
  })

  it("keeps the encoded side of transforming fields", () => {
    const schema = atLeastOne({ count: S.FiniteFromString, label: S.String })

    expectTypeOf<typeof schema.Type>().toEqualTypeOf<
      { readonly count: number; readonly label?: string } | { readonly count?: number; readonly label: string }
    >()
    expectTypeOf<typeof schema.Encoded>().toEqualTypeOf<{ readonly count?: string; readonly label?: string }>()
  })
})
