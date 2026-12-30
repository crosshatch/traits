import * as Array from "effect/Array"
import * as Record from "effect/Record"
import * as S from "effect/Schema"

type OptionalFields = { readonly [key: string]: S.Top }

type Member<Fields extends OptionalFields, Always extends S.Struct.Fields, Required extends keyof Fields> = S.Struct<
  Always & { readonly [Key in keyof Fields]: Key extends Required ? Fields[Key] : S.optionalKey<Fields[Key]> }
>

/** A struct in which every one of `fields` is optional but at least one is present, typed as a union with one member per field that requires it. `always` holds fields every member requires. Its JSON Schema is one object that lists each field once. */
export const atLeastOne = <const Fields extends OptionalFields, const Always extends S.Struct.Fields = {}>(
  fields: Fields,
  always?: Always
): S.refine<
  Extract<
    { readonly [Required in keyof Fields]: Member<Fields, Always, Required>["Type"] }[keyof Fields],
    Member<Fields, Always, never>["Type"]
  >,
  Member<Fields, Always, never>
> => {
  const keys = Record.keys(fields)
  const names = Array.join(keys, ", ")
  return S.Struct({
    ...always,
    ...Record.map(fields, S.optionalKey)
  }).check(
    S.makeFilter((value) => Array.some(keys, (key) => Record.has(value, key)), {
      identifier: "AtLeastOne",
      title: "At least one field",
      description: `At least one of ${names} is present.`,
      message: `Expected at least one of ${names}.`,
      toJsonSchema: () => ({ anyOf: Array.map(keys, (key) => ({ required: [key] })) })
    })
  ) as never
}
