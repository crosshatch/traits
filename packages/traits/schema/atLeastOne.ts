import * as Array from "effect/Array"
import * as Record from "effect/Record"
import * as S from "effect/Schema"

type OptionalFields = { readonly [key: string]: S.Top }

type Member<Fields extends OptionalFields, Always extends S.Struct.Fields, Required extends keyof Fields> = S.Struct<
  Always & { readonly [Key in keyof Fields]: Key extends Required ? Fields[Key] : S.optionalKey<Fields[Key]> }
>

/** A struct in which every one of `fields` is optional but at least one is present, as a union with one member per field that requires it. `always` holds fields every member requires. */
export const atLeastOne = <const Fields extends OptionalFields, const Always extends S.Struct.Fields = {}>(
  fields: Fields,
  always?: Always
): S.Union<ReadonlyArray<{ readonly [Required in keyof Fields]: Member<Fields, Always, Required> }[keyof Fields]>> =>
  S.Union(
    Array.map(
      Record.keys(fields),
      (required) =>
        S.Struct({
          ...always,
          ...Record.map(fields, (schema, key) => (key === required ? schema : schema.pipe(S.optionalKey)))
        }) as never
    )
  )
